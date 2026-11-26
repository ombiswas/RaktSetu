import type { BloodGroup } from './bloodGroups.js';
import type { EligibilityPolicy } from './eligibility.js';
import type { ResponsePredictorPort } from '../ports/response-predictor.port.js';
import { buildPreNotificationFeatureVector } from './features.builder.js';
import {
  computeAccessibility,
  computeHybridScore,
  computeRuleBasedFallbackScore,
} from './scoring.js';
import { MATCHING_CONFIG, type MatchingConfiguration } from '../matching.config.js';

export interface CandidateDonor {
  donorId: string;
  bloodGroup: BloodGroup;
  location: {
    type: 'Point';
    coordinates: [number, number]; // [lng, lat]
  };
  distanceMetres: number;
  dateOfBirth: Date;
  sex: 'male' | 'female' | 'other';
  weightKg: number;
  isAvailable: boolean;
  quietHours?: { start: string; end: string };
  lastDonationDate?: Date;
  temporaryDeferralUntil?: Date;
  estimatedTravelMinutes?: number;
  pastResponseRate?: number;
  pastNotifications7d?: number;
  donationHistory?: Array<{ donationDate: Date }>;
}

export interface MatchingRequestInput {
  requestId: string;
  hospitalId: string;
  bloodGroup: BloodGroup;
  component: 'whole_blood' | 'prbc';
  unitsNeeded: number;
  urgency: 'critical' | 'urgent' | 'standard';
  location: {
    type: 'Point';
    coordinates: [number, number];
  };
  neededBy: Date;
  createdAt?: Date;
}

export interface MatchingConfig {
  minCandidates: number;
  radiusStepsMetres: number[];
  policySnapshot: EligibilityPolicy;
}

export interface CandidateExplanation {
  p: number;
  accessibility: number;
  finalScore: number;
  rank: number;
}

export interface RankedCandidate {
  donorId: string;
  score: number;
  distanceMetres: number;
  estimatedTravelMinutes?: number;
  bloodGroup: BloodGroup;
  location: {
    type: 'Point';
    coordinates: [number, number];
  };
  explanation?: CandidateExplanation;
}

export interface RankingExecutionResult {
  rankedCandidates: RankedCandidate[];
  strategy: string;
  version: string;
  fallbackUsed: boolean;
  fallbackReason?: string;
  modelVersion?: string;
  mlPredictions?: Array<{
    donorId: string;
    probability: number;
  }>;
}

export interface RankingStrategy {
  readonly name: string;
  readonly version: string;
  rank(
    candidates: CandidateDonor[],
    request: MatchingRequestInput,
    config: MatchingConfig,
  ): Promise<RankedCandidate[] | RankingExecutionResult> | RankedCandidate[] | RankingExecutionResult;
}

/**
 * Normalizes ranking strategy output to a standardized RankingExecutionResult.
 */
export function normalizeRankingOutput(
  output: RankedCandidate[] | RankingExecutionResult,
  strategyName: string,
  strategyVersion: string,
): RankingExecutionResult {
  if (Array.isArray(output)) {
    return {
      rankedCandidates: output,
      strategy: strategyName,
      version: strategyVersion,
      fallbackUsed: false,
    };
  }
  return output;
}

/**
 * ProximityBaselineStrategy:
 * Baseline heuristic ordering purely by nearest physical distance to delivery target.
 */
export class ProximityBaselineStrategy implements RankingStrategy {
  readonly name = 'proximity_baseline';
  readonly version = '1.0.0';

  rank(
    candidates: CandidateDonor[],
    _request: MatchingRequestInput,
    _config: MatchingConfig,
  ): RankedCandidate[] {
    const sorted = [...candidates].sort((a, b) => a.distanceMetres - b.distanceMetres);

    return sorted.map((candidate, idx) => {
      const distanceKm = candidate.distanceMetres / 1000;
      const score = Math.round((1 / (1 + distanceKm)) * 1000) / 1000;

      return {
        donorId: candidate.donorId,
        score,
        distanceMetres: candidate.distanceMetres,
        estimatedTravelMinutes: candidate.estimatedTravelMinutes,
        bloodGroup: candidate.bloodGroup,
        location: candidate.location,
        explanation: {
          p: 0.0,
          accessibility: score,
          finalScore: score,
          rank: idx + 1,
        },
      };
    });
  }
}

/**
 * GeoOnlyStrategy:
 * Pure accessibility-driven ranking using exponential distance/time decay without ML scoring.
 */
export class GeoOnlyStrategy implements RankingStrategy {
  readonly name = 'geo_only';
  readonly version = '1.0.0';

  constructor(private readonly matchingConfig: MatchingConfiguration = MATCHING_CONFIG) {}

  rank(
    candidates: CandidateDonor[],
    _request: MatchingRequestInput,
    _config: MatchingConfig,
  ): RankingExecutionResult {
    const scored = candidates.map((candidate) => {
      const accessibility = computeAccessibility(
        candidate.distanceMetres,
        candidate.estimatedTravelMinutes,
        this.matchingConfig,
      );
      return { candidate, accessibility };
    });

    // Sort descending by accessibility (nearest/fastest first)
    scored.sort((a, b) => b.accessibility - a.accessibility);

    const rankedCandidates: RankedCandidate[] = scored.map((item, idx) => ({
      donorId: item.candidate.donorId,
      score: item.accessibility,
      distanceMetres: item.candidate.distanceMetres,
      estimatedTravelMinutes: item.candidate.estimatedTravelMinutes,
      bloodGroup: item.candidate.bloodGroup,
      location: item.candidate.location,
      explanation: {
        p: 0.0,
        accessibility: item.accessibility,
        finalScore: item.accessibility,
        rank: idx + 1,
      },
    }));

    return {
      rankedCandidates,
      strategy: this.name,
      version: this.version,
      fallbackUsed: false,
    };
  }
}

/**
 * MlOnlyStrategy:
 * Ranks strictly by predicted donor response probability (p).
 * Fallback: If predictor fails, ranks with rule-based accessibility and marks fallbackUsed = true.
 */
export class MlOnlyStrategy implements RankingStrategy {
  readonly name = 'ml_only';
  readonly version = '1.0.0';

  constructor(
    private readonly predictor: ResponsePredictorPort,
    private readonly matchingConfig: MatchingConfiguration = MATCHING_CONFIG,
  ) {}

  async rank(
    candidates: CandidateDonor[],
    request: MatchingRequestInput,
    _config: MatchingConfig,
  ): Promise<RankingExecutionResult> {
    if (candidates.length === 0) {
      return {
        rankedCandidates: [],
        strategy: this.name,
        version: this.version,
        fallbackUsed: false,
      };
    }

    try {
      const featureVectors = candidates.map((c) =>
        buildPreNotificationFeatureVector(c, request, request.createdAt),
      );

      const predictionResult = await this.predictor.predict(
        featureVectors,
        this.matchingConfig.schemaVersion,
      );

      const probMap = new Map<string, number>();
      for (const item of predictionResult.predictions) {
        if (item.donor_id) {
          probMap.set(item.donor_id, item.probability);
        }
      }

      const scored = candidates.map((candidate) => {
        const p = probMap.get(candidate.donorId) ?? 0.35;
        const accessibility = computeAccessibility(
          candidate.distanceMetres,
          candidate.estimatedTravelMinutes,
          this.matchingConfig,
        );
        return {
          candidate,
          p,
          accessibility,
          finalScore: p,
        };
      });

      // Sort descending by response probability p
      scored.sort((a, b) => b.finalScore - a.finalScore);

      const rankedCandidates: RankedCandidate[] = scored.map((item, idx) => ({
        donorId: item.candidate.donorId,
        score: item.finalScore,
        distanceMetres: item.candidate.distanceMetres,
        estimatedTravelMinutes: item.candidate.estimatedTravelMinutes,
        bloodGroup: item.candidate.bloodGroup,
        location: item.candidate.location,
        explanation: {
          p: item.p,
          accessibility: item.accessibility,
          finalScore: item.finalScore,
          rank: idx + 1,
        },
      }));

      const mlPredictions = predictionResult.predictions
        .filter((p) => p.donor_id !== undefined)
        .map((p) => ({
          donorId: p.donor_id as string,
          probability: p.probability,
        }));

      return {
        rankedCandidates,
        strategy: this.name,
        version: this.version,
        fallbackUsed: false,
        modelVersion: predictionResult.model_version,
        mlPredictions,
      };
    } catch (err: unknown) {
      // Predictor failure fallback path
      const fallbackReason = (err as Error)?.message ?? 'ML Predictor call failed';
      const fallbackScored = candidates.map((candidate) => {
        const detail = computeRuleBasedFallbackScore(
          candidate.distanceMetres,
          candidate.estimatedTravelMinutes,
          request.urgency,
          this.matchingConfig,
        );
        return { candidate, detail };
      });

      fallbackScored.sort((a, b) => b.detail.finalScore - a.detail.finalScore);

      const rankedCandidates: RankedCandidate[] = fallbackScored.map((item, idx) => ({
        donorId: item.candidate.donorId,
        score: item.detail.finalScore,
        distanceMetres: item.candidate.distanceMetres,
        estimatedTravelMinutes: item.candidate.estimatedTravelMinutes,
        bloodGroup: item.candidate.bloodGroup,
        location: item.candidate.location,
        explanation: {
          p: item.detail.p,
          accessibility: item.detail.accessibility,
          finalScore: item.detail.finalScore,
          rank: idx + 1,
        },
      }));

      return {
        rankedCandidates,
        strategy: this.name,
        version: this.version,
        fallbackUsed: true,
        fallbackReason,
      };
    }
  }
}

/**
 * HybridStrategy:
 * Combines predicted response probability (p) and geographic accessibility:
 * priority = (1 - a(u)) * p + a(u) * accessibility
 * Fallback: If predictor fails, ranks with rule-based score and marks fallbackUsed = true with the reason.
 */
export class HybridStrategy implements RankingStrategy {
  readonly name = 'hybrid';
  readonly version = '1.0.0';

  constructor(
    private readonly predictor: ResponsePredictorPort,
    private readonly matchingConfig: MatchingConfiguration = MATCHING_CONFIG,
  ) {}

  async rank(
    candidates: CandidateDonor[],
    request: MatchingRequestInput,
    _config: MatchingConfig,
  ): Promise<RankingExecutionResult> {
    if (candidates.length === 0) {
      return {
        rankedCandidates: [],
        strategy: this.name,
        version: this.version,
        fallbackUsed: false,
      };
    }

    try {
      const featureVectors = candidates.map((c) =>
        buildPreNotificationFeatureVector(c, request, request.createdAt),
      );

      const predictionResult = await this.predictor.predict(
        featureVectors,
        this.matchingConfig.schemaVersion,
      );

      const probMap = new Map<string, number>();
      for (const item of predictionResult.predictions) {
        if (item.donor_id) {
          probMap.set(item.donor_id, item.probability);
        }
      }

      const scored = candidates.map((candidate) => {
        const p = probMap.get(candidate.donorId) ?? 0.35;
        const detail = computeHybridScore(
          {
            p,
            urgency: request.urgency,
            distanceMetres: candidate.distanceMetres,
            travelMinutes: candidate.estimatedTravelMinutes,
          },
          this.matchingConfig,
        );

        return { candidate, detail };
      });

      // Sort descending by finalScore, tie-break by nearest distance
      scored.sort((a, b) => {
        if (b.detail.finalScore !== a.detail.finalScore) {
          return b.detail.finalScore - a.detail.finalScore;
        }
        return a.candidate.distanceMetres - b.candidate.distanceMetres;
      });

      const rankedCandidates: RankedCandidate[] = scored.map((item, idx) => ({
        donorId: item.candidate.donorId,
        score: item.detail.finalScore,
        distanceMetres: item.candidate.distanceMetres,
        estimatedTravelMinutes: item.candidate.estimatedTravelMinutes,
        bloodGroup: item.candidate.bloodGroup,
        location: item.candidate.location,
        explanation: {
          p: item.detail.p,
          accessibility: item.detail.accessibility,
          finalScore: item.detail.finalScore,
          rank: idx + 1,
        },
      }));

      const mlPredictions = predictionResult.predictions
        .filter((p) => p.donor_id !== undefined)
        .map((p) => ({
          donorId: p.donor_id as string,
          probability: p.probability,
        }));

      return {
        rankedCandidates,
        strategy: this.name,
        version: this.version,
        fallbackUsed: false,
        modelVersion: predictionResult.model_version,
        mlPredictions,
      };
    } catch (err: unknown) {
      // Predictor failure fallback path
      const fallbackReason = (err as Error)?.message ?? 'ML Predictor call failed';
      const fallbackScored = candidates.map((candidate) => {
        const detail = computeRuleBasedFallbackScore(
          candidate.distanceMetres,
          candidate.estimatedTravelMinutes,
          request.urgency,
          this.matchingConfig,
        );
        return { candidate, detail };
      });

      fallbackScored.sort((a, b) => {
        if (b.detail.finalScore !== a.detail.finalScore) {
          return b.detail.finalScore - a.detail.finalScore;
        }
        return a.candidate.distanceMetres - b.candidate.distanceMetres;
      });

      const rankedCandidates: RankedCandidate[] = fallbackScored.map((item, idx) => ({
        donorId: item.candidate.donorId,
        score: item.detail.finalScore,
        distanceMetres: item.candidate.distanceMetres,
        estimatedTravelMinutes: item.candidate.estimatedTravelMinutes,
        bloodGroup: item.candidate.bloodGroup,
        location: item.candidate.location,
        explanation: {
          p: item.detail.p,
          accessibility: item.detail.accessibility,
          finalScore: item.detail.finalScore,
          rank: idx + 1,
        },
      }));

      return {
        rankedCandidates,
        strategy: this.name,
        version: this.version,
        fallbackUsed: true,
        fallbackReason,
      };
    }
  }
}

/**
 * StrategyRegistry:
 * Manages available ranking strategies and selects them by name from configuration.
 */
export class StrategyRegistry {
  private readonly strategies = new Map<string, RankingStrategy>();
  private defaultStrategyName = 'hybrid';

  register(strategy: RankingStrategy): this {
    this.strategies.set(strategy.name, strategy);
    return this;
  }

  setDefault(name: string): this {
    if (!this.strategies.has(name)) {
      throw new Error(`Cannot set non-registered strategy '${name}' as default`);
    }
    this.defaultStrategyName = name;
    return this;
  }

  get(name?: string): RankingStrategy {
    const targetName = name || this.defaultStrategyName;
    const strategy = this.strategies.get(targetName);
    if (!strategy) {
      const fallback = this.strategies.get(this.defaultStrategyName) ?? this.strategies.get('proximity_baseline');
      if (!fallback) {
        throw new Error(`Strategy '${targetName}' not found and no fallback registered.`);
      }
      return fallback;
    }
    return strategy;
  }

  has(name: string): boolean {
    return this.strategies.has(name);
  }

  list(): string[] {
    return Array.from(this.strategies.keys());
  }
}
