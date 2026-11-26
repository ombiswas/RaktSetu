import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';
import { BloodRequestModel } from '../src/modules/blood-requests/blood-request.model.js';
import { ForecastingRepository } from '../src/modules/forecasting/forecasting.repository.js';
import { ForecastingService } from '../src/modules/forecasting/forecasting.service.js';
import { computeSeasonalNaiveFallback } from '../src/modules/forecasting/domain/seasonalNaiveFallback.js';
import type { DemandForecasterPort, MLForecastResponse } from '../src/modules/forecasting/forecaster.port.js';

describe('Forecasting Module', () => {
  let mongoServer: MongoMemoryServer;
  let repository: ForecastingRepository;

  beforeEach(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    repository = new ForecastingRepository();
  });

  afterEach(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  describe('Pure Seasonal Naive Fallback Domain Logic', () => {
    it('generates a 7-day forecast with residual bounds from historical demand series', () => {
      const history = [
        { date: '2024-01-01', demand: 10 },
        { date: '2024-01-02', demand: 12 },
        { date: '2024-01-03', demand: 8 },
        { date: '2024-01-04', demand: 15 },
        { date: '2024-01-05', demand: 11 },
        { date: '2024-01-06', demand: 6 },
        { date: '2024-01-07', demand: 5 },
        { date: '2024-01-08', demand: 11 },
        { date: '2024-01-09', demand: 13 },
        { date: '2024-01-10', demand: 7 },
        { date: '2024-01-11', demand: 14 },
        { date: '2024-01-12', demand: 10 },
        { date: '2024-01-13', demand: 5 },
        { date: '2024-01-14', demand: 6 },
      ];

      const result = computeSeasonalNaiveFallback(history, 'O+', 7);
      expect(result.bloodGroup).toBe('O+');
      expect(result.modelName).toBe('seasonal-naive-fallback');
      expect(result.forecast).toHaveLength(7);
      expect(result.metrics.mae).toBeGreaterThanOrEqual(0);
      expect(result.metrics.rmse).toBeGreaterThanOrEqual(result.metrics.mae);

      for (const pt of result.forecast) {
        expect(pt.predictedDemand).toBeGreaterThanOrEqual(0);
        expect(pt.lowerBound).toBeLessThanOrEqual(pt.predictedDemand);
        expect(pt.upperBound).toBeGreaterThanOrEqual(pt.predictedDemand);
      }
    });

    it('handles empty history gracefully', () => {
      const result = computeSeasonalNaiveFallback([], 'AB-', 7);
      expect(result.bloodGroup).toBe('AB-');
      expect(result.forecast).toHaveLength(7);
      expect(result.forecast[0].predictedDemand).toBe(0);
    });
  });

  describe('ForecastingRepository & Service Aggregation', () => {
    it('aggregates real blood requests by date and blood group', async () => {
      const hospitalId = new Types.ObjectId();
      const today = new Date();

      await BloodRequestModel.create([
        {
          hospitalId,
          bloodGroup: 'O+',
          component: 'whole_blood',
          unitsNeeded: 3,
          urgency: 'urgent',
          status: 'fulfilled',
          unitsConfirmed: 3,
          location: { type: 'Point', coordinates: [77.2, 28.6] },
          neededBy: new Date(),
          idempotencyKey: 'agg-req-1',
          createdAt: today,
        },
        {
          hospitalId,
          bloodGroup: 'O+',
          component: 'prbc',
          unitsNeeded: 2,
          urgency: 'critical',
          status: 'matching',
          unitsConfirmed: 0,
          location: { type: 'Point', coordinates: [77.2, 28.6] },
          neededBy: new Date(),
          idempotencyKey: 'agg-req-2',
          createdAt: today,
        },
        {
          hospitalId,
          bloodGroup: 'A-',
          component: 'whole_blood',
          unitsNeeded: 5,
          urgency: 'standard',
          status: 'notifying',
          unitsConfirmed: 0,
          location: { type: 'Point', coordinates: [77.2, 28.6] },
          neededBy: new Date(),
          idempotencyKey: 'agg-req-3',
          createdAt: today,
        },
      ]);

      const history = await repository.aggregateRequestHistory(30);
      expect(history['O+'].length).toBe(1);
      expect(history['O+'][0].demand).toBe(5); // 3 + 2
      expect(history['A-'].length).toBe(1);
      expect(history['A-'][0].demand).toBe(5);
      expect(history['B+'].length).toBe(0);
    });

    it('falls back to seasonal naive when ML predictor fails', async () => {
      const failingForecaster: DemandForecasterPort = {
        forecastDemand: vi.fn().mockRejectedValue(new Error('Connection timeout to ML service')),
      };

      const service = new ForecastingService(repository, failingForecaster);
      const forecastRecord = await service.getOrGenerateForecast(7, true);

      expect(forecastRecord.fallbackUsed).toBe(true);
      expect(forecastRecord.fallbackReason).toContain('Connection timeout to ML service');
      expect(forecastRecord.results).toHaveLength(8);
      expect(forecastRecord.results[0].modelName).toBe('seasonal-naive-fallback');
    });

    it('uses ML forecast results when available', async () => {
      const mockMlResponse: MLForecastResponse = {
        model_version: 'xgboost-ts-v2',
        generated_at: new Date().toISOString(),
        results: [
          {
            blood_group: 'O+',
            model_name: 'xgboost',
            metrics: { mae: 1.2, rmse: 1.8, mape: 8.5 },
            forecast: [
              { date: '2024-02-01', predicted_demand: 12.5, lower_bound: 9.0, upper_bound: 16.0 },
            ],
          },
        ],
      };

      const successForecaster: DemandForecasterPort = {
        forecastDemand: vi.fn().mockResolvedValue(mockMlResponse),
      };

      const service = new ForecastingService(repository, successForecaster);
      const forecastRecord = await service.getOrGenerateForecast(7, true);

      expect(forecastRecord.fallbackUsed).toBe(false);
      expect(forecastRecord.modelVersion).toBe('xgboost-ts-v2');
      expect(forecastRecord.results[0].modelName).toBe('xgboost');
      expect(forecastRecord.results[0].metrics.mape).toBe(8.5);
    });
  });
});
