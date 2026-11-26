import { SeededPRNG } from './prng.js';
import type { BloodGroup } from '../../matching/domain/bloodGroups.js';

export interface LatentDonorTraits {
  donorId: string;
  bloodGroup: BloodGroup;
  altruism: number; // [0, 1] unobserved intrinsic willingness
  fatigueResistance: number; // [0, 1] resistance to alert fatigue
  transportReadiness: number; // [0, 1] vehicle readiness / transit ease
  baseResponseRate: number; // [0, 1] observed past rate
  location: {
    lat: number;
    lng: number;
  };
  weightKg: number;
  sex: 'male' | 'female';
  isAvailable: boolean;
  daysSinceLastDonation: number;
  donationsLast12m: number;
  pastNotifications7d: number;
}

export interface GroundTruthSimulationConfig {
  baseResponsivenessShift: number; // default 0.0, varied in sensitivity [-0.2, +0.2]
  noiseLevel: number; // standard deviation of decision noise (default 0.5)
  distancePenaltyKm: number; // logistic penalty per 10km (default 0.08)
  delayPerKmSeconds: number; // delay slope (default 45s per km)
  minDelaySeconds: number; // minimum reaction latency (default 120s)
  expiryWindowMinutes: number; // request fulfillment deadline window (default 120m)
  unitsNeededPerRequest: number; // target confirmed donors needed
}

export const DEFAULT_GROUND_TRUTH_CONFIG: GroundTruthSimulationConfig = {
  baseResponsivenessShift: 0.0,
  noiseLevel: 0.5,
  distancePenaltyKm: 0.08,
  delayPerKmSeconds: 45.0,
  minDelaySeconds: 120.0,
  expiryWindowMinutes: 120.0,
  unitsNeededPerRequest: 2,
};

/**
 * Pure ground-truth response evaluation.
 * NOT identical to the scoring function or ML features.
 * Models intrinsic willingness, unobserved altruism, travel penalty, fatigue, and log-normal response delay.
 */
export function evaluateDonorResponse(
  donor: LatentDonorTraits,
  distanceKm: number,
  urgency: 'critical' | 'urgent' | 'standard',
  prng: SeededPRNG,
  config: GroundTruthSimulationConfig = DEFAULT_GROUND_TRUTH_CONFIG,
): { responded: boolean; responseDelaySeconds: number; trueProbability: number } {
  // Urgency multiplier on willingness
  const urgencyMultiplier = urgency === 'critical' ? 1.4 : urgency === 'urgent' ? 1.15 : 1.0;

  // Latent willingness formula:
  // Combines unobserved altruism (40%), transport readiness (20%), fatigue resistance (20%), and past rate (20%)
  const intrinsicWillingness =
    0.4 * donor.altruism +
    0.2 * donor.transportReadiness +
    0.2 * donor.fatigueResistance +
    0.2 * donor.baseResponseRate +
    config.baseResponsivenessShift;

  // Linear log-odds logit calculation
  // Distance penalty scales non-linearly with transit difficulty
  const fatiguePenalty = (donor.pastNotifications7d / 10.0) * (1.0 - donor.fatigueResistance);
  const distancePenalty = (distanceKm / 10.0) * config.distancePenaltyKm;

  const logit =
    -0.5 +
    1.8 * intrinsicWillingness * urgencyMultiplier -
    distancePenalty -
    1.2 * fatiguePenalty +
    prng.nextGaussian(0, config.noiseLevel);

  // Logistic sigmoid
  const trueProbability = 1.0 / (1.0 + Math.exp(-logit));
  const responded = prng.next() < trueProbability;

  // Response delay model: grows with distance + log-normal reaction time
  // If not responded, delay is effectively infinity/window expiry
  let responseDelaySeconds: number;
  if (responded) {
    const logNormalReaction = Math.exp(prng.nextGaussian(Math.log(config.minDelaySeconds), 0.4));
    const transitFrictionDelay = distanceKm * config.delayPerKmSeconds * (1.2 - 0.4 * donor.transportReadiness);
    responseDelaySeconds = Math.round(logNormalReaction + transitFrictionDelay);
  } else {
    responseDelaySeconds = config.expiryWindowMinutes * 60 + 1;
  }

  return { responded, responseDelaySeconds, trueProbability };
}
