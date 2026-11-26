import mongoose, { type Types } from 'mongoose';
import type { CandidateRepositoryPort } from './candidate.repository.js';
import type { MatchRunRepositoryPort } from './match-run.repository.js';
import type { RoutingProviderPort } from './ports/routing-provider.port.js';
import type { BloodRequestRepositoryPort } from '../blood-requests/blood-request.repository.js';
import type { HospitalRepositoryPort } from '../hospitals/hospital.repository.js';
import type { EventBusPort } from '../../common/ports/event-bus.port.js';
import {
  normalizeRankingOutput,
  type CandidateExplanation,
  type RankingStrategy,
} from './domain/ranking.js';
import type { Logger } from '../../common/logger/logger.js';
import type { IBloodRequest } from '../blood-requests/blood-request.model.js';
import type { IMatchRun } from './match-run.model.js';
import type { RequestCreatedEvent } from '../blood-requests/domain/events.js';
import { canTransition } from '../blood-requests/domain/requestStateMachine.js';
import { DEFAULT_ELIGIBILITY_POLICY, type EligibilityPolicy } from './domain/eligibility.js';
import { toCoarseLocation } from './domain/locationPrivacy.js';
import { NotFoundError, ForbiddenError } from '../../common/errors/app-error.js';

export interface MatchingExecutionOptions {
  minCandidates?: number;
  radiusStepsMetres?: number[];
  policySnapshot?: EligibilityPolicy;
}

export interface AnonymizedMatchRunCandidate {
  anonymizedDonorId: string;
  score: number;
  distanceMetres: number;
  estimatedTravelMinutes?: number;
  bloodGroup: string;
  coarseLocation: {
    type: 'Point';
    coordinates: [number, number];
  };
  explanation?: CandidateExplanation;
}

export interface AnonymizedMatchRun {
  _id: Types.ObjectId | string;
  requestId: Types.ObjectId | string;
  strategy: string;
  algorithmVersion: string;
  fallbackUsed?: boolean;
  fallbackReason?: string;
  modelVersion?: string;
  config: {
    minCandidates: number;
    radiusStepsMetres: number[];
    policySnapshot: Record<string, unknown>;
  };
  radiusSteps: Array<{
    step: number;
    radiusMetres: number;
    candidatesFound: number;
  }>;
  candidates: AnonymizedMatchRunCandidate[];
  timings: {
    startedAt: Date;
    completedAt: Date;
    durationMs: number;
  };
  createdAt: Date;
}

export class MatchingEngineService {
  constructor(
    private readonly candidateRepository: CandidateRepositoryPort,
    private readonly matchRunRepository: MatchRunRepositoryPort,
    private readonly routingProvider: RoutingProviderPort,
    private readonly bloodRequestRepository: BloodRequestRepositoryPort,
    private readonly hospitalRepository: HospitalRepositoryPort,
    private readonly eventBus: EventBusPort,
    private readonly rankingStrategy: RankingStrategy,
    private readonly logger: Logger,
    private readonly defaultPolicy: EligibilityPolicy = DEFAULT_ELIGIBILITY_POLICY,
  ) {}

  setupEventListeners(): void {
    this.eventBus.subscribe<RequestCreatedEvent>('RequestCreated', async (event) => {
      try {
        this.logger.info({ requestId: event.requestId }, 'MatchingEngine: RequestCreated received');
        const request = await this.bloodRequestRepository.findById(event.requestId);
        if (!request) {
          this.logger.warn({ requestId: event.requestId }, 'MatchingEngine: Request not found');
          return;
        }

        // Transition request from 'created' to 'matching'
        if (canTransition(request.status, 'matching')) {
          await this.bloodRequestRepository.updateStatus(request._id.toString(), 'matching');
        }

        // Execute matching run
        await this.executeMatching(request);
      } catch (err) {
        this.logger.error(
          { err, requestId: event.requestId },
          'MatchingEngine: Failed to process RequestCreated event',
        );
      }
    });
  }

  async runForRequest(requestId: string): Promise<IMatchRun | null> {
    const request = await this.bloodRequestRepository.findById(requestId);
    if (!request) return null;
    return this.executeMatching(request);
  }

  async executeMatching(
    request: IBloodRequest,
    options?: MatchingExecutionOptions,
  ): Promise<IMatchRun> {
    const startedAt = new Date();
    const minCandidates = options?.minCandidates ?? 5;
    const radiusStepsMetres = options?.radiusStepsMetres ?? [5000, 10000, 25000, 50000];
    const policy = options?.policySnapshot ?? this.defaultPolicy;

    const recordedSteps: Array<{
      step: number;
      radiusMetres: number;
      candidatesFound: number;
    }> = [];

    let accumulatedCandidates: Awaited<
      ReturnType<CandidateRepositoryPort['findWithinRadius']>
    > = [];

    // Adaptive radius expansion
    for (let i = 0; i < radiusStepsMetres.length; i++) {
      const radius = radiusStepsMetres[i];
      const found = await this.candidateRepository.findWithinRadius(
        request.location.coordinates,
        radius,
        request.bloodGroup,
        startedAt,
        policy,
      );

      accumulatedCandidates = found;
      recordedSteps.push({
        step: i + 1,
        radiusMetres: radius,
        candidatesFound: found.length,
      });

      // Stop expanding as soon as minimum target candidates are found
      if (found.length >= minCandidates) {
        this.logger.debug(
          { step: i + 1, radius, count: found.length },
          'Target candidate threshold reached; stopping radius expansion',
        );
        break;
      }
    }

    // Optional routing provider estimates (failures never break matching)
    await Promise.all(
      accumulatedCandidates.map(async (candidate) => {
        try {
          const route = await this.routingProvider.getRoute(
            candidate.location.coordinates,
            request.location.coordinates,
          );
          if (route) {
            candidate.estimatedTravelMinutes = route.durationMinutes;
          }
        } catch (err) {
          this.logger.debug({ err }, 'Routing duration estimate omitted');
        }
      }),
    );

    // Apply ranking strategy (medical compatibility and eligibility are already hard-filtered)
    const rawRankingResult = await this.rankingStrategy.rank(
      accumulatedCandidates,
      {
        requestId: request._id.toString(),
        hospitalId: request.hospitalId.toString(),
        bloodGroup: request.bloodGroup,
        component: request.component,
        unitsNeeded: request.unitsNeeded,
        urgency: request.urgency,
        location: request.location,
        neededBy: request.neededBy,
        createdAt: request.createdAt,
      },
      {
        minCandidates,
        radiusStepsMetres,
        policySnapshot: policy,
      },
    );

    const rankingResult = normalizeRankingOutput(
      rawRankingResult,
      this.rankingStrategy.name,
      this.rankingStrategy.version,
    );

    // Map to persistent candidate entries with coarse locations for privacy and explanations
    const persistentCandidates = rankingResult.rankedCandidates.map((r) => ({
      donorId: new mongoose.Types.ObjectId(r.donorId),
      score: r.score,
      distanceMetres: r.distanceMetres,
      estimatedTravelMinutes: r.estimatedTravelMinutes,
      bloodGroup: r.bloodGroup,
      coarseLocation: toCoarseLocation(r.location),
      explanation: r.explanation,
    }));

    const completedAt = new Date();

    const mlPredictions = rankingResult.mlPredictions?.map((p) => ({
      donorId: new mongoose.Types.ObjectId(p.donorId),
      probability: p.probability,
    }));

    const matchRun = await this.matchRunRepository.create({
      requestId: request._id,
      hospitalId: request.hospitalId,
      strategy: rankingResult.strategy,
      algorithmVersion: rankingResult.version,
      fallbackUsed: rankingResult.fallbackUsed,
      fallbackReason: rankingResult.fallbackReason,
      modelVersion: rankingResult.modelVersion,
      mlPredictions,
      config: {
        minCandidates,
        radiusStepsMetres,
        policySnapshot: policy as unknown as Record<string, unknown>,
      },
      radiusSteps: recordedSteps,
      candidates: persistentCandidates,
      timings: {
        startedAt,
        completedAt,
        durationMs: completedAt.getTime() - startedAt.getTime(),
      },
    });

    this.logger.info(
      {
        matchRunId: matchRun._id,
        requestId: request._id,
        strategy: rankingResult.strategy,
        fallbackUsed: rankingResult.fallbackUsed,
        candidatesRanked: rankingResult.rankedCandidates.length,
      },
      'MatchRun completed and recorded',
    );

    return matchRun;
  }

  async getMatchRunsForRequest(
    userId: string,
    requestId: string,
    userRole?: string,
  ): Promise<AnonymizedMatchRun[]> {
    const isAdmin = userRole === 'admin';

    if (!isAdmin) {
      const hospital = await this.hospitalRepository.findByUserId(userId);
      if (!hospital) {
        throw new ForbiddenError('Hospital profile required.');
      }

      const bloodRequest = await this.bloodRequestRepository.findByIdAndHospitalId(
        requestId,
        hospital._id.toString(),
      );
      if (!bloodRequest) {
        throw new NotFoundError(`Blood request '${requestId}' not found`);
      }
    } else {
      const bloodRequest = await this.bloodRequestRepository.findById(requestId);
      if (!bloodRequest) {
        throw new NotFoundError(`Blood request '${requestId}' not found`);
      }
    }

    const runs = await this.matchRunRepository.findByRequestId(requestId);

    // Anonymize donor identification: provide coarse location and masked ID.
    // Crucial requirement: per-candidate explanations and audit fields are shown to Admin ONLY.
    return runs.map((run) => ({
      _id: run._id,
      requestId: run.requestId,
      strategy: run.strategy,
      algorithmVersion: run.algorithmVersion,
      fallbackUsed: isAdmin ? run.fallbackUsed : undefined,
      fallbackReason: isAdmin ? run.fallbackReason : undefined,
      modelVersion: isAdmin ? run.modelVersion : undefined,
      config: run.config,
      radiusSteps: run.radiusSteps,
      timings: run.timings,
      candidates: run.candidates.map((c) => ({
        anonymizedDonorId: `DONOR-${c.donorId.toString().slice(-6).toUpperCase()}`,
        score: c.score,
        distanceMetres: c.distanceMetres,
        estimatedTravelMinutes: c.estimatedTravelMinutes,
        bloodGroup: c.bloodGroup,
        coarseLocation: c.coarseLocation,
        // Explanation shown to Admin ONLY
        explanation: isAdmin ? c.explanation : undefined,
      })),
      createdAt: run.createdAt,
    }));
  }
}
