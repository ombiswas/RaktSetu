import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { HttpResponsePredictor } from '../src/modules/matching/adapters/ml/http-response-predictor.adapter.js';
import {
  PredictorCircuitOpenError,
  PredictorResponseError,
  PredictorSchemaMismatchError,
  PredictorTimeoutError,
} from '../src/modules/matching/domain/predictor-errors.js';
import type { PreNotificationFeatureVector } from '../src/modules/matching/domain/features.builder.js';

describe('HttpResponsePredictor Adapter', () => {
  const sampleVector: PreNotificationFeatureVector = {
    donor_id: 'DONOR-1',
    distance_km: 5.0,
    travel_minutes: 15.0,
    days_since_last_donation: 90,
    donations_last_12m: 1,
    past_response_rate: 0.8,
    past_notifications_7d: 1,
    hour_of_day: 14,
    day_of_week: 2,
    urgency: 'critical',
    units_needed: 2,
    blood_group_rarity: 0.05,
  };

  const sampleSuccessResponse = {
    model_version: '1.0.0',
    feature_schema_version: 'v1',
    predictions: [
      {
        donor_id: 'DONOR-1',
        probability: 0.75,
        calibrated: true,
      },
    ],
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('successfully predicts batch and verifies schema version', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => sampleSuccessResponse,
    });
    vi.stubGlobal('fetch', fetchMock);

    const predictor = new HttpResponsePredictor({
      baseUrl: 'http://localhost:7860',
      apiKey: 'test-secret-key',
    });

    const result = await predictor.predict([sampleVector], 'v1');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.model_version).toBe('1.0.0');
    expect(result.predictions).toHaveLength(1);
    expect(result.predictions[0].probability).toBe(0.75);
    expect(predictor.getCircuitState()).toBe('CLOSED');
  });

  it('times out after 1.5s, retries once, and throws PredictorTimeoutError', async () => {
    const fetchMock = vi.fn().mockImplementation((_url, options) => {
      return new Promise((_resolve, reject) => {
        // Listen to abort signal
        options.signal.addEventListener('abort', () => {
          const err = new Error('The operation was aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const predictor = new HttpResponsePredictor({
      baseUrl: 'http://localhost:7860',
      apiKey: 'test-secret-key',
      timeoutMs: 50, // Short timeout for rapid test
      maxRetries: 1,
    });

    await expect(predictor.predict([sampleVector])).rejects.toThrow(PredictorTimeoutError);
    // 1 initial attempt + 1 retry = 2 attempts
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries once on transient HTTP error and succeeds if second attempt passes', async () => {
    let callCount = 0;
    const fetchMock = vi.fn().mockImplementation(async () => {
      callCount++;
      if (callCount === 1) {
        return {
          ok: false,
          status: 500,
          text: async () => 'Internal Server Error',
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => sampleSuccessResponse,
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const predictor = new HttpResponsePredictor({
      baseUrl: 'http://localhost:7860',
      apiKey: 'test-secret-key',
      maxRetries: 1,
    });

    const result = await predictor.predict([sampleVector]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.predictions[0].probability).toBe(0.75);
    expect(predictor.getCircuitState()).toBe('CLOSED');
  });

  it('trips circuit breaker to OPEN after failureThreshold consecutive failures', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      text: async () => 'Service Unavailable',
    });
    vi.stubGlobal('fetch', fetchMock);

    const predictor = new HttpResponsePredictor({
      baseUrl: 'http://localhost:7860',
      apiKey: 'test-secret-key',
      failureThreshold: 2,
      maxRetries: 0,
      resetTimeoutMs: 500,
    });

    // Attempt 1 -> fails
    await expect(predictor.predict([sampleVector])).rejects.toThrow(PredictorResponseError);
    expect(predictor.getCircuitState()).toBe('CLOSED');

    // Attempt 2 -> fails -> trips breaker to OPEN
    await expect(predictor.predict([sampleVector])).rejects.toThrow(PredictorResponseError);
    expect(predictor.getCircuitState()).toBe('OPEN');

    // Attempt 3 -> Circuit is OPEN, fails fast without invoking fetch!
    fetchMock.mockClear();
    await expect(predictor.predict([sampleVector])).rejects.toThrow(PredictorCircuitOpenError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('transitions from OPEN to HALF_OPEN after cooldown and resets to CLOSED on probe success', async () => {
    let returnSuccess = false;
    const fetchMock = vi.fn().mockImplementation(async () => {
      if (!returnSuccess) {
        return {
          ok: false,
          status: 500,
          text: async () => 'Error',
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => sampleSuccessResponse,
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const predictor = new HttpResponsePredictor({
      baseUrl: 'http://localhost:7860',
      apiKey: 'test-secret-key',
      failureThreshold: 1,
      maxRetries: 0,
      resetTimeoutMs: 50, // 50ms cooldown
    });

    // Trip circuit to OPEN
    await expect(predictor.predict([sampleVector])).rejects.toThrow();
    expect(predictor.getCircuitState()).toBe('OPEN');

    // Wait for resetTimeoutMs cooldown
    await new Promise((resolve) => setTimeout(resolve, 60));

    expect(predictor.getCircuitState()).toBe('HALF_OPEN');

    // Probe succeeds
    returnSuccess = true;
    const result = await predictor.predict([sampleVector]);
    expect(result.predictions[0].probability).toBe(0.75);
    expect(predictor.getCircuitState()).toBe('CLOSED');
  });

  it('rejects unknown or mismatched schema version with PredictorSchemaMismatchError and does not retry', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 422,
      text: async () => 'Unknown or unsupported feature schema version: v999',
    });
    vi.stubGlobal('fetch', fetchMock);

    const predictor = new HttpResponsePredictor({
      baseUrl: 'http://localhost:7860',
      apiKey: 'test-secret-key',
      maxRetries: 1,
    });

    await expect(predictor.predict([sampleVector], 'v999')).rejects.toThrow(PredictorSchemaMismatchError);
    // Non-transient 422 should not be retried
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('splits large instance batch into chunks matching maxBatchSize', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        model_version: '1.0.0',
        feature_schema_version: 'v1',
        predictions: [{ donor_id: 'D-X', probability: 0.5, calibrated: true }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const predictor = new HttpResponsePredictor({
      baseUrl: 'http://localhost:7860',
      apiKey: 'test-secret-key',
      maxBatchSize: 2,
    });

    const fiveInstances = [
      { ...sampleVector, donor_id: 'D-1' },
      { ...sampleVector, donor_id: 'D-2' },
      { ...sampleVector, donor_id: 'D-3' },
      { ...sampleVector, donor_id: 'D-4' },
      { ...sampleVector, donor_id: 'D-5' },
    ];

    const result = await predictor.predict(fiveInstances);
    // 5 instances with maxBatchSize=2 splits into 3 batches (2, 2, 1)
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result.predictions).toHaveLength(3);
  });
});
