import { ForecastingRepository } from './forecasting.repository.js';
import type { DemandForecasterPort } from './forecaster.port.js';
import type { IForecastRecord, IGroupForecast } from './forecasting.model.js';
import {
  computeSeasonalNaiveFallback,
  type HistoryByGroup,
} from './domain/seasonalNaiveFallback.js';
import type { BloodGroup } from '../matching/domain/bloodGroups.js';

const BLOOD_GROUPS: BloodGroup[] = ['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+'];

export class ForecastingService {
  constructor(
    private readonly repository: ForecastingRepository,
    private readonly forecaster: DemandForecasterPort,
  ) {}

  /**
   * Generates or fetches current forecasts.
   * If fresh data is requested or none exists, aggregates request history, calls ML service,
   * falls back to seasonal-naive on ML failure, and persists the record.
   */
  async getOrGenerateForecast(horizonDays: number = 7, forceRefresh: boolean = false): Promise<IForecastRecord> {
    if (!forceRefresh) {
      const existing = await this.repository.getLatestForecast();
      // Use existing if generated within last 6 hours
      if (existing) {
        const ageHours = (Date.now() - new Date(existing.generatedAt).getTime()) / (1000 * 60 * 60);
        if (ageHours < 6) {
          return existing;
        }
      }
    }

    const history = await this.repository.aggregateRequestHistory(60);

    let modelVersion = 'forecasting-v1';
    let fallbackUsed = false;
    let fallbackReason: string | null = null;
    let groupResults: IGroupForecast[] = [];

    try {
      const mlResponse = await this.forecaster.forecastDemand(history, horizonDays);
      modelVersion = mlResponse.model_version;
      groupResults = mlResponse.results.map((r) => ({
        bloodGroup: r.blood_group,
        modelName: r.model_name,
        metrics: {
          mae: r.metrics.mae,
          rmse: r.metrics.rmse,
          mape: r.metrics.mape ?? null,
        },
        forecast: r.forecast.map((f) => ({
          date: f.date,
          predictedDemand: f.predicted_demand,
          lowerBound: f.lower_bound ?? null,
          upperBound: f.upper_bound ?? null,
        })),
      }));
    } catch (err) {
      fallbackUsed = true;
      fallbackReason = err instanceof Error ? err.message : 'ML service unreachable';

      // Fallback: seasonal naive for each blood group
      groupResults = BLOOD_GROUPS.map((bg) =>
        computeSeasonalNaiveFallback(history[bg] || [], bg, horizonDays),
      );
    }

    const recordToSave: Partial<IForecastRecord> = {
      modelVersion,
      fallbackUsed,
      fallbackReason,
      horizonDays,
      results: groupResults,
      generatedAt: new Date(),
    };

    return this.repository.saveForecast(recordToSave);
  }

  async getHistoricalDemand(days: number = 60): Promise<HistoryByGroup> {
    return this.repository.aggregateRequestHistory(days);
  }
}
