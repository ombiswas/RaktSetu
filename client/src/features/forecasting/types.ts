export type BloodGroup = 'O-' | 'O+' | 'B-' | 'B+' | 'A-' | 'A+' | 'AB-' | 'AB+';

export interface ForecastHorizonPoint {
  date: string;
  predictedDemand: number;
  lowerBound?: number | null;
  upperBound?: number | null;
}

export interface ForecastMetrics {
  mae: number;
  rmse: number;
  mape?: number | null;
}

export interface GroupForecast {
  bloodGroup: BloodGroup;
  modelName: string;
  metrics: ForecastMetrics;
  forecast: ForecastHorizonPoint[];
}

export interface ForecastRecord {
  _id: string;
  modelVersion: string;
  fallbackUsed: boolean;
  fallbackReason?: string | null;
  horizonDays: number;
  results: GroupForecast[];
  generatedAt: string;
  createdAt: string;
}

export interface HistoricalDemandPoint {
  date: string;
  demand: number;
}

export interface ForecastResponsePayload {
  forecast: ForecastRecord;
  history: Record<BloodGroup, HistoricalDemandPoint[]>;
}
