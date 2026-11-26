import type { BloodGroup } from '../../matching/domain/bloodGroups.js';
import type { IForecastHorizonPoint, IForecastMetrics, IGroupForecast } from '../forecasting.model.js';

export interface DailyDemandAggregation {
  date: string;
  demand: number;
}

export type HistoryByGroup = Record<BloodGroup, DailyDemandAggregation[]>;

/**
 * Pure seasonal-naive forecasting fallback (repetition of lag 7 with mean residual bounds).
 */
export function computeSeasonalNaiveFallback(
  history: DailyDemandAggregation[],
  bloodGroup: BloodGroup,
  horizonDays: number = 7,
): IGroupForecast {
  if (history.length === 0) {
    const emptyPoints: IForecastHorizonPoint[] = Array.from({ length: horizonDays }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() + i + 1);
      return {
        date: d.toISOString().split('T')[0],
        predictedDemand: 0,
        lowerBound: 0,
        upperBound: 0,
      };
    });

    return {
      bloodGroup,
      modelName: 'seasonal-naive-fallback',
      metrics: { mae: 0, rmse: 0, mape: null },
      forecast: emptyPoints,
    };
  }

  // Sort history chronologically
  const sorted = [...history].sort((a, b) => a.date.localeCompare(b.date));
  const demands = sorted.map((h) => h.demand);
  const seasonLength = 7;

  const lastSeason: number[] = [];
  if (demands.length < seasonLength) {
    const avg = demands.reduce((a, b) => a + b, 0) / demands.length;
    for (let i = 0; i < seasonLength; i++) {
      lastSeason.push(avg);
    }
  } else {
    for (let i = demands.length - seasonLength; i < demands.length; i++) {
      lastSeason.push(demands[i]);
    }
  }

  // Calculate residual std
  let residualStd = 1.0;
  if (demands.length > seasonLength) {
    const residuals: number[] = [];
    for (let i = seasonLength; i < demands.length; i++) {
      residuals.push(demands[i] - demands[i - seasonLength]);
    }
    const meanRes = residuals.reduce((a, b) => a + b, 0) / residuals.length;
    const variance =
      residuals.reduce((a, b) => a + (b - meanRes) ** 2, 0) / Math.max(1, residuals.length - 1);
    residualStd = Math.max(0.5, Math.sqrt(variance));
  }

  const lastDateStr = sorted[sorted.length - 1].date;
  const lastDate = new Date(lastDateStr);

  const forecastPoints: IForecastHorizonPoint[] = [];
  for (let i = 0; i < horizonDays; i++) {
    const nextDate = new Date(lastDate);
    nextDate.setDate(nextDate.getDate() + i + 1);
    const pred = Math.max(0, Math.round(lastSeason[i % seasonLength] * 100) / 100);
    const lower = Math.max(0, Math.round((pred - 1.96 * residualStd) * 100) / 100);
    const upper = Math.round((pred + 1.96 * residualStd) * 100) / 100;

    forecastPoints.push({
      date: nextDate.toISOString().split('T')[0],
      predictedDemand: pred,
      lowerBound: lower,
      upperBound: upper,
    });
  }

  // Calculate naive metrics on history
  let mae = 0;
  let rmse = 0;
  let mape: number | null = null;
  if (demands.length > seasonLength) {
    let sumAbs = 0;
    let sumSq = 0;
    let nonZeroCount = 0;
    let sumPerc = 0;
    const count = demands.length - seasonLength;

    for (let i = seasonLength; i < demands.length; i++) {
      const err = demands[i] - demands[i - seasonLength];
      sumAbs += Math.abs(err);
      sumSq += err * err;
      if (demands[i] >= 3) {
        sumPerc += Math.abs(err / demands[i]);
        nonZeroCount++;
      }
    }
    mae = Math.round((sumAbs / count) * 1000) / 1000;
    rmse = Math.round(Math.sqrt(sumSq / count) * 1000) / 1000;
    if (nonZeroCount >= 3) {
      mape = Math.round((sumPerc / nonZeroCount) * 10000) / 100;
    }
  }

  const metrics: IForecastMetrics = { mae, rmse, mape };

  return {
    bloodGroup,
    modelName: 'seasonal-naive-fallback',
    metrics,
    forecast: forecastPoints,
  };
}
