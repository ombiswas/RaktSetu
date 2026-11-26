import type { BloodGroup } from '../matching/domain/bloodGroups.js';
import type { HistoryByGroup } from './domain/seasonalNaiveFallback.js';

export interface MLForecastPoint {
  date: string;
  predicted_demand: number;
  lower_bound?: number | null;
  upper_bound?: number | null;
}

export interface MLForecastMetrics {
  mae: number;
  rmse: number;
  mape?: number | null;
}

export interface MLGroupForecastResult {
  blood_group: BloodGroup;
  model_name: string;
  metrics: MLForecastMetrics;
  forecast: MLForecastPoint[];
}

export interface MLForecastResponse {
  model_version: string;
  generated_at: string;
  results: MLGroupForecastResult[];
}

export interface DemandForecasterPort {
  forecastDemand(
    history: HistoryByGroup,
    horizonDays: number,
  ): Promise<MLForecastResponse>;
}
