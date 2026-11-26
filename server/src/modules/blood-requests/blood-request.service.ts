import type { BloodRequestRepositoryPort } from './blood-request.repository.js';
import type { HospitalRepositoryPort } from '../hospitals/hospital.repository.js';
import type { EventBusPort } from '../../common/ports/event-bus.port.js';
import type { Logger } from '../../common/logger/logger.js';
import type { IBloodRequest } from './blood-request.model.js';
import type { BloodGroup } from '../matching/domain/bloodGroups.js';
import type { BloodComponent, RequestUrgency, RequestCreatedEvent } from './domain/events.js';
import {
  transitionRequestStatus,
  type RequestStatus,
} from './domain/requestStateMachine.js';
import {
  NotFoundError,
  ForbiddenError,
  ValidationError,
} from '../../common/errors/app-error.js';

export interface CreateBloodRequestInput {
  bloodGroup: BloodGroup;
  component: BloodComponent;
  unitsNeeded: number;
  urgency: RequestUrgency;
  location?: {
    type: 'Point';
    coordinates: [number, number];
  };
  neededBy: string | Date;
}

export interface ListBloodRequestsQuery {
  status?: RequestStatus;
  bloodGroup?: BloodGroup;
  urgency?: RequestUrgency;
  page?: number;
  limit?: number;
}

export class BloodRequestService {
  constructor(
    private readonly bloodRequestRepository: BloodRequestRepositoryPort,
    private readonly hospitalRepository: HospitalRepositoryPort,
    private readonly eventBus: EventBusPort,
    private readonly logger: Logger,
  ) {}

  async createRequest(
    userId: string,
    idempotencyKey: string,
    input: CreateBloodRequestInput,
  ): Promise<IBloodRequest> {
    const hospital = await this.hospitalRepository.findByUserId(userId);
    if (!hospital) {
      throw new ForbiddenError(
        'Hospital facility profile must be completed before creating emergency blood requests.',
      );
    }

    const hospitalIdStr = hospital._id.toString();

    // Idempotency check: if request with this idempotency key already exists for this hospital, return it
    const existing = await this.bloodRequestRepository.findByIdempotencyKey(
      hospitalIdStr,
      idempotencyKey,
    );
    if (existing) {
      this.logger.info(
        { requestId: existing._id, hospitalId: hospitalIdStr, idempotencyKey },
        'Idempotent blood request matched; returning existing record',
      );
      return existing;
    }

    // Validate neededBy is in the future
    const neededByDate = new Date(input.neededBy);
    if (isNaN(neededByDate.getTime())) {
      throw new ValidationError('neededBy must be a valid date');
    }
    if (neededByDate.getTime() <= Date.now()) {
      throw new ValidationError('neededBy date must be in the future');
    }

    const location = input.location ?? hospital.location;

    const request = await this.bloodRequestRepository.create({
      hospitalId: hospital._id,
      bloodGroup: input.bloodGroup,
      component: input.component,
      unitsNeeded: input.unitsNeeded,
      urgency: input.urgency,
      location,
      neededBy: neededByDate,
      idempotencyKey,
      status: 'created',
      unitsConfirmed: 0,
    });

    this.logger.info(
      { requestId: request._id, hospitalId: hospitalIdStr, bloodGroup: request.bloodGroup },
      'Blood request created',
    );

    // Emit domain event for matching subscriber
    await this.eventBus.publish<RequestCreatedEvent>({
      eventName: 'RequestCreated',
      requestId: request._id.toString(),
      hospitalId: hospitalIdStr,
      bloodGroup: request.bloodGroup,
      component: request.component,
      unitsNeeded: request.unitsNeeded,
      urgency: request.urgency,
      location: request.location,
      neededBy: request.neededBy,
      occurredAt: new Date(),
    });

    return request;
  }

  async listRequests(
    userId: string,
    query: ListBloodRequestsQuery,
  ): Promise<{
    items: IBloodRequest[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const hospital = await this.hospitalRepository.findByUserId(userId);
    if (!hospital) {
      throw new ForbiddenError('Hospital profile required to view blood requests.');
    }

    const hospitalIdStr = hospital._id.toString();

    // Enforce pagination caps (default 10, max 50)
    const page = Math.max(1, query.page ?? 1);
    const rawLimit = query.limit ?? 10;
    const limit = Math.min(50, Math.max(1, rawLimit));

    const { items, total } = await this.bloodRequestRepository.findWithPagination(
      {
        hospitalId: hospitalIdStr,
        status: query.status,
        bloodGroup: query.bloodGroup,
        urgency: query.urgency,
      },
      { page, limit },
    );

    const totalPages = Math.ceil(total / limit) || 1;

    return {
      items,
      total,
      page,
      limit,
      totalPages,
    };
  }

  async getRequestById(userId: string, id: string): Promise<IBloodRequest> {
    const hospital = await this.hospitalRepository.findByUserId(userId);
    if (!hospital) {
      throw new ForbiddenError('Hospital profile required.');
    }

    const request = await this.bloodRequestRepository.findByIdAndHospitalId(
      id,
      hospital._id.toString(),
    );
    if (!request) {
      throw new NotFoundError(`Blood request '${id}' not found`);
    }

    return request;
  }

  async cancelRequest(userId: string, id: string): Promise<IBloodRequest> {
    const request = await this.getRequestById(userId, id);

    // State machine validation
    const nextStatus = transitionRequestStatus(request.status, 'cancelled');

    const updated = await this.bloodRequestRepository.updateStatus(id, nextStatus);
    if (!updated) {
      throw new NotFoundError(`Blood request '${id}' not found`);
    }

    this.logger.info({ requestId: id, status: nextStatus }, 'Blood request cancelled');
    return updated;
  }

  async closeRequest(userId: string, id: string): Promise<IBloodRequest> {
    const request = await this.getRequestById(userId, id);

    // Determine target status based on fulfillment
    let targetStatus: RequestStatus;
    if (request.unitsConfirmed >= request.unitsNeeded) {
      targetStatus = 'fulfilled';
    } else if (request.unitsConfirmed > 0) {
      targetStatus = 'partially_fulfilled';
    } else {
      targetStatus = 'cancelled';
    }

    const nextStatus = transitionRequestStatus(request.status, targetStatus);

    const updated = await this.bloodRequestRepository.updateStatus(id, nextStatus);
    if (!updated) {
      throw new NotFoundError(`Blood request '${id}' not found`);
    }

    this.logger.info({ requestId: id, status: nextStatus }, 'Blood request closed');
    return updated;
  }
}
