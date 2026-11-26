import type { BloodGroup } from './bloodGroups.js';
import type { EligibilityPolicy } from './eligibility.js';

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
}

export interface MatchingConfig {
  minCandidates: number;
  radiusStepsMetres: number[];
  policySnapshot: EligibilityPolicy;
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
}

export interface RankingStrategy {
  readonly name: string;
  readonly version: string;
  rank(
    candidates: CandidateDonor[],
    request: MatchingRequestInput,
    config: MatchingConfig,
  ): Promise<RankedCandidate[]> | RankedCandidate[];
}

/**
 * ProximityBaselineStrategy:
 * Baseline heuristic ordering purely by nearest physical distance to delivery target.
 * Medical compatibility and clinical eligibility are hard preconditions that have already
 * been verified prior to calling this ranker.
 */
export class ProximityBaselineStrategy implements RankingStrategy {
  readonly name = 'proximity_baseline';
  readonly version = '1.0.0';

  rank(
    candidates: CandidateDonor[],
    _request: MatchingRequestInput,
    _config: MatchingConfig,
  ): RankedCandidate[] {
    // Sort strictly by nearest distance in metres (ascending)
    const sorted = [...candidates].sort((a, b) => a.distanceMetres - b.distanceMetres);

    return sorted.map((candidate) => {
      // Score decreases monotonically with distance from target:
      // score = 1 / (1 + distance_km)
      const distanceKm = candidate.distanceMetres / 1000;
      const score = Math.round((1 / (1 + distanceKm)) * 1000) / 1000;

      return {
        donorId: candidate.donorId,
        score,
        distanceMetres: candidate.distanceMetres,
        estimatedTravelMinutes: candidate.estimatedTravelMinutes,
        bloodGroup: candidate.bloodGroup,
        location: candidate.location,
      };
    });
  }
}
