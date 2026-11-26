import type { Types } from 'mongoose';
import { BloodRequestModel, type IBloodRequest } from '../blood-requests/blood-request.model.js';
import { NotificationModel, type INotification } from './notification.model.js';
import type { NotificationRepository } from './notification.repository.js';
import type { PushSubscriptionRepository } from './push-subscription.repository.js';
import type { NotificationChannelPort } from './ports/notification-channel.port.js';
import type { MatchingEngineService } from '../matching/matching-engine.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type { DonorRepositoryPort } from '../donors/donor.repository.js';
import type { HospitalRepositoryPort } from '../hospitals/hospital.repository.js';
import type { Logger } from '../../common/logger/logger.js';
import { NotFoundError, ConflictError, ForbiddenError } from '../../common/errors/app-error.js';
import { canTransition } from '../blood-requests/domain/requestStateMachine.js';
import type { IMatchRunCandidate } from '../matching/match-run.model.js';

export interface BatchDispatchOptions {
  batchSize?: number;
  waitWindowSeconds?: number;
}

export interface LiveStatusSummary {
  requestId: string;
  status: string;
  unitsNeeded: number;
  unitsConfirmed: number;
  batchNo: number;
  nextActionAt: Date | null;
  counts: {
    pending: number;
    accepted: number;
    declined: number;
    expired: number;
  };
  revealedContacts: Array<{
    donorId: string;
    fullName: string;
    phone: string;
    bloodGroup: string;
    acceptedAt: Date;
  }>;
}

export class NotificationWorkflowService {
  constructor(
    private readonly notificationRepository: NotificationRepository,
    private readonly pushSubscriptionRepository: PushSubscriptionRepository,
    private readonly channels: NotificationChannelPort[],
    private readonly matchingEngine: MatchingEngineService,
    private readonly donorRepository: DonorRepositoryPort,
    private readonly hospitalRepository: HospitalRepositoryPort,
    private readonly auditService: AuditService,
    private readonly logger: Logger,
  ) {}

  /**
   * Register push notification subscription for a user
   */
  async registerPushSubscription(
    userId: string,
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  ) {
    return this.pushSubscriptionRepository.upsert({
      userId,
      endpoint: subscription.endpoint,
      keys: subscription.keys,
    });
  }

  /**
   * Send the initial top-K batch after matching is triggered
   */
  async sendTopKBatch(requestId: string, options: BatchDispatchOptions = {}): Promise<void> {
    const batchSize = options.batchSize ?? 5;
    const waitWindow = options.waitWindowSeconds ?? 600; // 10 minutes

    const request = await BloodRequestModel.findById(requestId);
    if (!request) {
      throw new NotFoundError('Blood request not found');
    }

    if (request.status === 'fulfilled' || request.status === 'cancelled' || request.status === 'expired') {
      return;
    }

    // Execute matching engine run
    const matchRun = await this.matchingEngine.runForRequest(requestId);
    if (!matchRun || matchRun.candidates.length === 0) {
      this.logger.info({ requestId }, 'No matching donors found for request');
      return;
    }

    // Determine candidates not yet notified
    const alreadyNotified = new Set(
      (request.workflow?.notifiedDonorIds || []).map((id) => id.toString()),
    );

    const eligibleCandidates = matchRun.candidates.filter(
      (c: IMatchRunCandidate) => !alreadyNotified.has(c.donorId.toString()),
    );

    const batchCandidates = eligibleCandidates.slice(0, batchSize);
    if (batchCandidates.length === 0) {
      this.logger.info({ requestId }, 'All current candidates have already been notified');
      return;
    }

    const currentBatchNo = (request.workflow?.batchNo || 0) + 1;
    const expiresAt = new Date(Date.now() + waitWindow * 1000);
    const nextActionAt = expiresAt;

    // Transition request status if valid (created -> matching -> notifying)
    if (request.status === 'created' && canTransition(request.status, 'matching')) {
      request.status = 'matching';
    }
    if (canTransition(request.status, 'notifying')) {
      request.status = 'notifying';
    }

    // Create notifications and dispatch channels
    for (const candidate of batchCandidates) {
      const donor = await this.donorRepository.findById(candidate.donorId.toString());
      if (!donor) continue;

      const channelStatuses: Array<{
        channel: 'in_app' | 'email' | 'web_push';
        status: 'sent' | 'failed' | 'skipped';
        sentAt?: Date;
      }> = [];

      const payload = {
        title: `Urgent: Blood Needed (${request.bloodGroup})`,
        body: `A patient needs ${request.unitsNeeded} unit(s) of ${request.bloodGroup} ${request.component}. Can you donate?`,
        data: { requestId: request._id.toString() },
      };

      for (const channel of this.channels) {
        try {
          const sent = await channel.send(donor.userId.toString(), payload);
          channelStatuses.push({
            channel: channel.channelName,
            status: sent ? 'sent' : 'failed',
            sentAt: new Date(),
          });
        } catch {
          channelStatuses.push({
            channel: channel.channelName,
            status: 'failed',
          });
        }
      }

      await this.notificationRepository.create({
        requestId: request._id,
        donorId: candidate.donorId,
        matchRunId: matchRun._id,
        batchNo: currentBatchNo,
        channelStatuses,
        expiresAt,
      });

      request.workflow = request.workflow || {
        batchNo: 0,
        waitWindowSeconds: waitWindow,
        currentRadiusKm: 5,
        notifiedDonorIds: [],
      };
      request.workflow.notifiedDonorIds.push(candidate.donorId as unknown as Types.ObjectId);
    }

    request.workflow = request.workflow || {
      batchNo: 0,
      waitWindowSeconds: waitWindow,
      currentRadiusKm: 5,
      notifiedDonorIds: [],
    };
    request.workflow.batchNo = currentBatchNo;
    request.workflow.nextActionAt = nextActionAt;
    request.workflow.lockedUntil = null;
    request.workflow.lockedBy = null;

    await request.save();

    this.logger.info(
      { requestId, batchNo: currentBatchNo, count: batchCandidates.length, nextActionAt },
      'Batch notifications dispatched successfully',
    );
  }

  /**
   * Atomic scheduler loop worker method: claims due requests, evaluates fulfillments,
   * expires timed-out notifications, dispatches next batch or expands matching radius.
   */
  async processDueRequests(workerId: string): Promise<number> {
    const now = new Date();
    const lockDurationMs = 30000; // 30 second lease
    const lockExpiry = new Date(now.getTime() + lockDurationMs);

    let processedCount = 0;

    // Find and lock one due request atomically
    while (true) {
      const claimFilter = {
        status: { $in: ['notifying', 'partially_fulfilled'] },
        'workflow.nextActionAt': { $lte: now },
        $or: [
          { 'workflow.lockedUntil': null },
          { 'workflow.lockedUntil': { $lte: now } },
        ],
      };

      const request = await BloodRequestModel.findOneAndUpdate(
        claimFilter,
        {
          $set: {
            'workflow.lockedUntil': lockExpiry,
            'workflow.lockedBy': workerId,
          },
        },
        { new: true },
      );

      if (!request) {
        break; // No more due requests available to claim
      }

      processedCount++;
      try {
        await this.handleDueRequest(request);
      } catch (err) {
        this.logger.error({ err, requestId: request._id }, 'Error processing due blood request workflow');
      } finally {
        // Clear lock on the request
        await BloodRequestModel.findByIdAndUpdate(request._id, {
          $set: {
            'workflow.lockedUntil': null,
            'workflow.lockedBy': null,
          },
        });
      }
    }

    return processedCount;
  }

  private async handleDueRequest(request: IBloodRequest): Promise<void> {
    const now = new Date();

    // Check if request is already fulfilled
    if (request.unitsConfirmed >= request.unitsNeeded) {
      if (canTransition(request.status, 'fulfilled')) {
        request.status = 'fulfilled';
      }
      if (request.workflow) {
        request.workflow.nextActionAt = null;
      }
      await request.save();
      return;
    }

    // Expire pending notifications that have reached expiresAt
    await NotificationModel.updateMany(
      {
        requestId: request._id,
        response: 'pending',
        expiresAt: { $lte: now },
      },
      {
        $set: {
          response: 'expired',
          respondedAt: now,
        },
      },
    );

    // Re-check needed units
    const remainingUnits = request.unitsNeeded - request.unitsConfirmed;
    if (remainingUnits <= 0) {
      if (canTransition(request.status, 'fulfilled')) {
        request.status = 'fulfilled';
      }
      if (request.workflow) {
        request.workflow.nextActionAt = null;
      }
      await request.save();
      return;
    }

    // Dispatch next batch or trigger expanded matching
    const batchSize = Math.max(5, remainingUnits * 3);
    const waitWindow = request.workflow?.waitWindowSeconds || 600;

    const matchRun = await this.matchingEngine.runForRequest(request._id.toString());
    const alreadyNotified = new Set(
      (request.workflow?.notifiedDonorIds || []).map((id) => id.toString()),
    );

    const eligibleCandidates = (matchRun?.candidates || []).filter(
      (c: IMatchRunCandidate) => !alreadyNotified.has(c.donorId.toString()),
    );

    if (eligibleCandidates.length === 0) {
      // No more candidates in current search radius; expand radius or mark no more available
      const currentRadius = request.workflow?.currentRadiusKm || 5;
      const nextRadiusSteps = [5, 10, 25, 50];
      const nextRadius = nextRadiusSteps.find((r) => r > currentRadius);

      if (nextRadius) {
        this.logger.info(
          { requestId: request._id, fromRadius: currentRadius, toRadius: nextRadius },
          'Expanding matching radius for request',
        );
        request.workflow = request.workflow || {
          batchNo: 0,
          waitWindowSeconds: waitWindow,
          currentRadiusKm: currentRadius,
          notifiedDonorIds: [],
        };
        request.workflow.currentRadiusKm = nextRadius;
        // Schedule next check immediately for the expanded run
        request.workflow.nextActionAt = new Date();
        await request.save();
        return;
      }

      this.logger.warn({ requestId: request._id }, 'All radius steps exhausted without fulfilling request');
      if (request.workflow) {
        request.workflow.nextActionAt = null; // Pause until new donors or manual update
      }
      await request.save();
      return;
    }

    // Notify next batch
    const batchCandidates = eligibleCandidates.slice(0, batchSize);
    const nextBatchNo = (request.workflow?.batchNo || 0) + 1;
    const expiresAt = new Date(Date.now() + waitWindow * 1000);

    for (const candidate of batchCandidates) {
      const donor = await this.donorRepository.findById(candidate.donorId.toString());
      if (!donor) continue;

      const channelStatuses: Array<{
        channel: 'in_app' | 'email' | 'web_push';
        status: 'sent' | 'failed' | 'skipped';
        sentAt?: Date;
      }> = [];

      const payload = {
        title: `Urgent: Blood Needed (${request.bloodGroup})`,
        body: `A patient needs ${request.unitsNeeded} unit(s) of ${request.bloodGroup} ${request.component}. Can you donate?`,
        data: { requestId: request._id.toString() },
      };

      for (const channel of this.channels) {
        try {
          const sent = await channel.send(donor.userId.toString(), payload);
          channelStatuses.push({
            channel: channel.channelName,
            status: sent ? 'sent' : 'failed',
            sentAt: new Date(),
          });
        } catch {
          channelStatuses.push({
            channel: channel.channelName,
            status: 'failed',
          });
        }
      }

      await this.notificationRepository.create({
        requestId: request._id,
        donorId: candidate.donorId,
        matchRunId: matchRun?._id,
        batchNo: nextBatchNo,
        channelStatuses,
        expiresAt,
      });

      request.workflow?.notifiedDonorIds.push(candidate.donorId as unknown as Types.ObjectId);
    }

    if (request.workflow) {
      request.workflow.batchNo = nextBatchNo;
      request.workflow.nextActionAt = expiresAt;
    }
    await request.save();
  }

  /**
   * Donor accepts notification atomically.
   * If unitsNeeded is already reached or request is fulfilled, throws 409 ConflictError without mutating counts.
   */
  async acceptNotification(userId: string, notificationId: string): Promise<INotification> {
    const donor = await this.donorRepository.findByUserId(userId);
    if (!donor) {
      throw new ForbiddenError('Donor profile required to accept notifications');
    }

    const notification = await this.notificationRepository.findById(notificationId);
    if (!notification) {
      throw new NotFoundError('Notification not found');
    }

    if (notification.donorId.toString() !== donor._id.toString()) {
      throw new ForbiddenError('Cannot respond to notification addressed to another donor');
    }

    // Idempotent: if already accepted by this donor, return existing state
    if (notification.response === 'accepted') {
      return notification;
    }

    // Check expiration
    if (notification.response === 'expired' || notification.expiresAt < new Date()) {
      notification.response = 'expired';
      await notification.save();
      throw new ConflictError('This donation request notification has expired');
    }

    // Check request state
    const request = await BloodRequestModel.findById(notification.requestId);
    if (!request) {
      throw new NotFoundError('Blood request not found');
    }

    if (request.status === 'fulfilled' || request.unitsConfirmed >= request.unitsNeeded) {
      throw new ConflictError('This blood request has already been fully fulfilled');
    }

    // Atomic increment using conditional query to prevent race conditions for the last unit
    const updatedRequest = await BloodRequestModel.findOneAndUpdate(
      {
        _id: request._id,
        $expr: { $lt: ['$unitsConfirmed', '$unitsNeeded'] },
      },
      {
        $inc: { unitsConfirmed: 1 },
        $push: {
          revealedContacts: {
            donorId: donor._id,
            fullName: donor.fullName,
            phone: donor.phone,
            bloodGroup: donor.bloodGroup,
            acceptedAt: new Date(),
          },
        },
      },
      { new: true },
    );

    if (!updatedRequest) {
      // Race condition hit: another donor claimed the final unit simultaneously
      throw new ConflictError('All needed units have just been confirmed by other donors');
    }

    // Transition request status to partially_fulfilled or fulfilled
    const nextStatus =
      updatedRequest.unitsConfirmed >= updatedRequest.unitsNeeded
        ? 'fulfilled'
        : 'partially_fulfilled';

    if (canTransition(updatedRequest.status, nextStatus)) {
      updatedRequest.status = nextStatus;
      if (nextStatus === 'fulfilled' && updatedRequest.workflow) {
        updatedRequest.workflow.nextActionAt = null;
      }
      await updatedRequest.save();
    }

    // Update notification record
    notification.response = 'accepted';
    notification.respondedAt = new Date();
    await notification.save();

    // Audit log entry for contact reveal
    await this.auditService.logAction({
      actorId: userId,
      action: 'DONOR_CONTACT_REVEALED',
      targetId: donor._id.toString(),
      details: {
        requestId: request._id.toString(),
        donorId: donor._id.toString(),
        hospitalId: request.hospitalId.toString(),
        unitsConfirmed: updatedRequest.unitsConfirmed,
        unitsNeeded: updatedRequest.unitsNeeded,
      },
    });

    return notification;
  }

  /**
   * Donor declines notification
   */
  async declineNotification(userId: string, notificationId: string): Promise<INotification> {
    const donor = await this.donorRepository.findByUserId(userId);
    if (!donor) {
      throw new ForbiddenError('Donor profile required');
    }

    const notification = await this.notificationRepository.findById(notificationId);
    if (!notification) {
      throw new NotFoundError('Notification not found');
    }

    if (notification.donorId.toString() !== donor._id.toString()) {
      throw new ForbiddenError('Cannot respond to notification addressed to another donor');
    }

    if (notification.response === 'declined') {
      return notification;
    }

    notification.response = 'declined';
    notification.respondedAt = new Date();
    await notification.save();

    return notification;
  }

  /**
   * Retrieve pending notifications for donor inbox
   */
  async getDonorNotifications(userId: string): Promise<INotification[]> {
    const donor = await this.donorRepository.findByUserId(userId);
    if (!donor) {
      return [];
    }

    return this.notificationRepository.findByDonorId(donor._id.toString());
  }

  /**
   * Hospital polling endpoint for live status of a request
   */
  async getLiveStatus(userId: string, requestId: string): Promise<LiveStatusSummary> {
    const hospital = await this.hospitalRepository.findByUserId(userId);
    if (!hospital) {
      throw new ForbiddenError('Hospital profile required');
    }

    const request = await BloodRequestModel.findOne({
      _id: requestId,
      hospitalId: hospital._id,
    });

    if (!request) {
      throw new NotFoundError('Blood request not found');
    }

    const counts = await this.notificationRepository.countByRequestIdAndResponse(requestId);

    return {
      requestId: request._id.toString(),
      status: request.status,
      unitsNeeded: request.unitsNeeded,
      unitsConfirmed: request.unitsConfirmed,
      batchNo: request.workflow?.batchNo || 0,
      nextActionAt: request.workflow?.nextActionAt || null,
      counts,
      revealedContacts: (request.revealedContacts || []).map((rc) => ({
        donorId: rc.donorId.toString(),
        fullName: rc.fullName,
        phone: rc.phone,
        bloodGroup: rc.bloodGroup,
        acceptedAt: rc.acceptedAt,
      })),
    };
  }
}
