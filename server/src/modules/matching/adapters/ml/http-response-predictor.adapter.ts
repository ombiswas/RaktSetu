import type { ResponsePredictorPort, PredictorBatchResponse } from '../../ports/response-predictor.port.js';
import type { PreNotificationFeatureVector } from '../../domain/features.builder.js';
import {
  PredictorCircuitOpenError,
  PredictorResponseError,
  PredictorSchemaMismatchError,
  PredictorTimeoutError,
} from '../../domain/predictor-errors.js';
import { MATCHING_CONFIG } from '../../matching.config.js';
import type { Logger } from '../../../../common/logger/logger.js';

export type CircuitBreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface HttpResponsePredictorOptions {
  baseUrl?: string;
  apiKey?: string;
  timeoutMs?: number;
  maxRetries?: number;
  failureThreshold?: number;
  resetTimeoutMs?: number;
  maxBatchSize?: number;
  logger?: Logger;
}

export class HttpResponsePredictor implements ResponsePredictorPort {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private readonly maxBatchSize: number;
  private readonly logger?: Logger;

  private circuitState: CircuitBreakerState = 'CLOSED';
  private consecutiveFailures = 0;
  private lastFailureTimestamp = 0;

  constructor(options: HttpResponsePredictorOptions = {}) {
    this.baseUrl = (options.baseUrl || 'http://localhost:7860').replace(/\/+$/, '');
    this.apiKey = options.apiKey || 'raktsetu-dev-internal-key-secure';
    this.timeoutMs = options.timeoutMs ?? MATCHING_CONFIG.predictorTimeoutMs;
    this.maxRetries = options.maxRetries ?? MATCHING_CONFIG.predictorMaxRetries;
    this.failureThreshold = options.failureThreshold ?? MATCHING_CONFIG.circuitBreaker.failureThreshold;
    this.resetTimeoutMs = options.resetTimeoutMs ?? MATCHING_CONFIG.circuitBreaker.resetTimeoutMs;
    this.maxBatchSize = options.maxBatchSize ?? MATCHING_CONFIG.maxBatchSize;
    this.logger = options.logger;
  }

  getCircuitState(): CircuitBreakerState {
    this.evaluateCircuitState();
    return this.circuitState;
  }

  // Allow resetting circuit breaker for testing or administrative recovery
  resetCircuitBreaker(): void {
    this.circuitState = 'CLOSED';
    this.consecutiveFailures = 0;
    this.lastFailureTimestamp = 0;
  }

  private evaluateCircuitState(): void {
    if (this.circuitState === 'OPEN') {
      const elapsed = Date.now() - this.lastFailureTimestamp;
      if (elapsed >= this.resetTimeoutMs) {
        this.circuitState = 'HALF_OPEN';
        this.logger?.info('Predictor circuit breaker transitioning from OPEN to HALF_OPEN probe state');
      }
    }
  }

  private recordSuccess(): void {
    if (this.circuitState === 'HALF_OPEN') {
      this.logger?.info('Predictor circuit breaker probe succeeded: transitioning from HALF_OPEN to CLOSED');
    }
    this.circuitState = 'CLOSED';
    this.consecutiveFailures = 0;
  }

  private recordFailure(): void {
    this.consecutiveFailures++;
    this.lastFailureTimestamp = Date.now();

    if (this.circuitState === 'HALF_OPEN' || this.consecutiveFailures >= this.failureThreshold) {
      this.circuitState = 'OPEN';
      this.logger?.warn(
        { consecutiveFailures: this.consecutiveFailures, resetTimeoutMs: this.resetTimeoutMs },
        'Predictor circuit breaker tripped to OPEN',
      );
    }
  }

  async predict(
    instances: PreNotificationFeatureVector[],
    schemaVersion: string = MATCHING_CONFIG.schemaVersion,
  ): Promise<PredictorBatchResponse> {
    if (instances.length === 0) {
      return {
        model_version: 'none',
        feature_schema_version: schemaVersion,
        predictions: [],
      };
    }

    // 1. Check circuit breaker state
    this.evaluateCircuitState();
    if (this.circuitState === 'OPEN') {
      const remainingCooldown = Math.max(0, this.resetTimeoutMs - (Date.now() - this.lastFailureTimestamp));
      throw new PredictorCircuitOpenError(remainingCooldown);
    }

    // 2. Batch slicing if instances exceed maxBatchSize
    if (instances.length > this.maxBatchSize) {
      const batches: PreNotificationFeatureVector[][] = [];
      for (let i = 0; i < instances.length; i += this.maxBatchSize) {
        batches.push(instances.slice(i, i + this.maxBatchSize));
      }

      let modelVersion = 'unknown';
      const allPredictions: PredictorBatchResponse['predictions'] = [];

      for (const batch of batches) {
        const batchResult = await this.executeBatchWithRetry(batch, schemaVersion);
        modelVersion = batchResult.model_version;
        allPredictions.push(...batchResult.predictions);
      }

      return {
        model_version: modelVersion,
        feature_schema_version: schemaVersion,
        predictions: allPredictions,
      };
    }

    return this.executeBatchWithRetry(instances, schemaVersion);
  }

  private async executeBatchWithRetry(
    instances: PreNotificationFeatureVector[],
    schemaVersion: string,
  ): Promise<PredictorBatchResponse> {
    let attemptsLeft = 1 + this.maxRetries;
    let lastError: Error | null = null;

    while (attemptsLeft > 0) {
      attemptsLeft--;
      try {
        const result = await this.dispatchHttpRequest(instances, schemaVersion);
        this.recordSuccess();
        return result;
      } catch (err: unknown) {
        lastError = err as Error;

        // If schema mismatch or validation error (422), do not retry — it's not transient
        if (err instanceof PredictorSchemaMismatchError) {
          this.recordFailure();
          throw err;
        }

        if (attemptsLeft > 0) {
          this.logger?.debug({ attemptsLeft, err }, 'Predictor call failed, retrying once...');
        }
      }
    }

    // All retries exhausted: trip circuit breaker and throw typed error
    this.recordFailure();
    throw lastError ?? new Error('Unknown predictor failure');
  }

  private async dispatchHttpRequest(
    instances: PreNotificationFeatureVector[],
    schemaVersion: string,
  ): Promise<PredictorBatchResponse> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    const payload = {
      schema_version: schemaVersion,
      instances,
    };

    try {
      const response = await fetch(`${this.baseUrl}/v1/predict/response`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Key': this.apiKey,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        const status = response.status;
        let responseBody: string;
        try {
          responseBody = await response.text();
        } catch {
          responseBody = 'Failed to read response body';
        }

        if (status === 422) {
          throw new PredictorSchemaMismatchError(schemaVersion, responseBody);
        }

        throw new PredictorResponseError(status, responseBody);
      }

      const data = (await response.json()) as PredictorBatchResponse;

      // Verify returned schema version contract
      if (data.feature_schema_version !== schemaVersion) {
        throw new PredictorSchemaMismatchError(
          schemaVersion,
          `Service returned mismatched schema '${data.feature_schema_version}' (expected '${schemaVersion}')`,
        );
      }

      return data;
    } catch (err: unknown) {
      if (err instanceof PredictorSchemaMismatchError || err instanceof PredictorResponseError) {
        throw err;
      }

      // Check for AbortError / Timeout
      if ((err as Error)?.name === 'AbortError') {
        throw new PredictorTimeoutError(this.timeoutMs);
      }

      throw new PredictorResponseError(500, (err as Error)?.message || 'Network error');
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
