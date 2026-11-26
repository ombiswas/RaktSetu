import { MATCHING_CONFIG, type MatchingConfiguration, type UrgencyWeights } from '../matching.config.js';

export interface ScoringCandidateInput {
  p: number;
  urgency: keyof UrgencyWeights;
  distanceMetres: number;
  travelMinutes?: number | null;
}

export interface CandidateScoreDetail {
  p: number;
  accessibility: number;
  finalScore: number;
}

/**
 * Pure function: calculates accessibility score using exponential decay.
 * accessibility = exp(-travelCost / tau)
 * Uses travel time (minutes) when available, otherwise falls back to road distance (km).
 */
export function computeAccessibility(
  distanceMetres: number,
  travelMinutes?: number | null,
  config: MatchingConfiguration = MATCHING_CONFIG,
): number {
  const hasTravelTime =
    travelMinutes !== undefined &&
    travelMinutes !== null &&
    !Number.isNaN(travelMinutes) &&
    travelMinutes >= 0;

  let travelCost: number;
  let tau: number;

  if (hasTravelTime) {
    travelCost = travelMinutes;
    tau = config.tauMinutes;
  } else {
    // Distance in kilometres
    travelCost = Math.max(0, distanceMetres) / 1000;
    tau = config.tauDistanceKm;
  }

  if (tau <= 0) {
    return 0;
  }

  const rawAccessibility = Math.exp(-travelCost / tau);
  // Bound to [0, 1] and round to 4 decimal places
  return Math.round(Math.min(1.0, Math.max(0.0, rawAccessibility)) * 10000) / 10000;
}

/**
 * Pure function: calculates hybrid donor priority score.
 * priority = (1 - a(u)) * p + a(u) * accessibility
 * Where a(u) is an urgency-dependent weight defined in matching.config.ts.
 */
export function computeHybridScore(
  input: ScoringCandidateInput,
  config: MatchingConfiguration = MATCHING_CONFIG,
): CandidateScoreDetail {
  const boundedP = Math.min(1.0, Math.max(0.0, input.p));
  const accessibility = computeAccessibility(input.distanceMetres, input.travelMinutes, config);
  const a_u = config.urgencyWeights[input.urgency] ?? config.urgencyWeights.standard;

  const rawPriority = (1 - a_u) * boundedP + a_u * accessibility;
  const finalScore = Math.round(Math.min(1.0, Math.max(0.0, rawPriority)) * 10000) / 10000;

  return {
    p: Math.round(boundedP * 10000) / 10000,
    accessibility,
    finalScore,
  };
}

/**
 * Pure function: calculates rule-based fallback score when ML prediction is unavailable.
 * Uses a heuristic baseline score driven by accessibility and urgency.
 */
export function computeRuleBasedFallbackScore(
  distanceMetres: number,
  travelMinutes?: number | null,
  urgency: keyof UrgencyWeights = 'standard',
  config: MatchingConfiguration = MATCHING_CONFIG,
): CandidateScoreDetail {
  const accessibility = computeAccessibility(distanceMetres, travelMinutes, config);
  // When ML is down, surrogate likelihood assumes conservative baseline (0.35)
  const surrogateP = 0.35;
  const a_u = config.urgencyWeights[urgency] ?? config.urgencyWeights.standard;

  const rawPriority = (1 - a_u) * surrogateP + a_u * accessibility;
  const finalScore = Math.round(Math.min(1.0, Math.max(0.0, rawPriority)) * 10000) / 10000;

  return {
    p: surrogateP,
    accessibility,
    finalScore,
  };
}
