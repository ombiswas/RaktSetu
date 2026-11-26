/**
 * Matching and scoring configuration parameters.
 * Encapsulates urgency weights, decay constants, circuit breaker parameters,
 * and feature schema versions.
 */

export interface UrgencyWeights {
  critical: number;
  urgent: number;
  standard: number;
}

export interface MatchingConfiguration {
  urgencyWeights: UrgencyWeights;
  tauMinutes: number;
  tauDistanceKm: number;
  predictorTimeoutMs: number;
  predictorMaxRetries: number;
  circuitBreaker: {
    failureThreshold: number;
    resetTimeoutMs: number;
  };
  schemaVersion: string;
  defaultStrategy: 'hybrid' | 'geo_only' | 'ml_only' | 'proximity_baseline';
  maxBatchSize: number;
}

export const MATCHING_CONFIG: MatchingConfiguration = {
  // a(u) in: priority = (1 - a(u)) * p + a(u) * accessibility
  // For critical emergency deliveries, higher weight is given to accessibility (proximity/travel speed).
  // For standard requests, higher weight is given to donor response likelihood (p).
  urgencyWeights: {
    critical: 0.70,
    urgent: 0.50,
    standard: 0.30,
  },
  // Tau parameter for accessibility decay: accessibility = exp(-travelCost / tau)
  tauMinutes: 30.0,
  tauDistanceKm: 15.0,
  // HTTP Response Predictor constants
  predictorTimeoutMs: 1500, // 1.5 s timeout constraint
  predictorMaxRetries: 1,    // Single retry on transient failure
  circuitBreaker: {
    failureThreshold: 3,     // Open after 3 consecutive failures
    resetTimeoutMs: 10000,   // 10 s cooldown before half-open probe
  },
  schemaVersion: 'v1',
  defaultStrategy: 'hybrid',
  maxBatchSize: 100,
};
