/**
 * Typed error hierarchy for ML Response Predictor failures.
 */

export class PredictorError extends Error {
  constructor(
    message: string,
    public readonly code: string = 'PREDICTOR_ERROR',
    public readonly isTransient: boolean = false,
  ) {
    super(message);
    this.name = 'PredictorError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class PredictorTimeoutError extends PredictorError {
  constructor(timeoutMs: number) {
    super(`ML Predictor timed out after ${timeoutMs}ms`, 'PREDICTOR_TIMEOUT', true);
    this.name = 'PredictorTimeoutError';
  }
}

export class PredictorCircuitOpenError extends PredictorError {
  constructor(cooldownRemainingMs: number) {
    super(
      `ML Predictor circuit breaker is OPEN. Cooldown remaining: ${cooldownRemainingMs}ms`,
      'PREDICTOR_CIRCUIT_OPEN',
      false,
    );
    this.name = 'PredictorCircuitOpenError';
  }
}

export class PredictorSchemaMismatchError extends PredictorError {
  constructor(schemaVersion: string, detail?: string) {
    super(
      `Feature schema version '${schemaVersion}' rejected: ${detail ?? 'schema mismatch'}`,
      'PREDICTOR_SCHEMA_MISMATCH',
      false,
    );
    this.name = 'PredictorSchemaMismatchError';
  }
}

export class PredictorResponseError extends PredictorError {
  constructor(
    public readonly statusCode: number,
    detail: string,
  ) {
    super(
      `ML Predictor returned HTTP ${statusCode}: ${detail}`,
      'PREDICTOR_HTTP_ERROR',
      statusCode >= 500,
    );
    this.name = 'PredictorResponseError';
  }
}
