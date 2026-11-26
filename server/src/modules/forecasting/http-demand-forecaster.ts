import type { DemandForecasterPort, MLForecastResponse } from './forecaster.port.js';
import type { HistoryByGroup } from './domain/seasonalNaiveFallback.js';

export interface HttpDemandForecasterOptions {
  baseUrl: string;
  internalKey: string;
  timeoutMs?: number;
}

export class HttpDemandForecaster implements DemandForecasterPort {
  private readonly baseUrl: string;
  private readonly internalKey: string;
  private readonly timeoutMs: number;

  constructor(options: HttpDemandForecasterOptions) {
    this.baseUrl = (options.baseUrl || 'http://localhost:7860').replace(/\/+$/, '');
    this.internalKey = options.internalKey;
    this.timeoutMs = options.timeoutMs ?? 3000;
  }

  async forecastDemand(
    history: HistoryByGroup,
    horizonDays: number = 7,
  ): Promise<MLForecastResponse> {
    const controller = new AbortController();
    const timeoutTimer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(`${this.baseUrl}/v1/forecast`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Key': this.internalKey,
        },
        body: JSON.stringify({
          horizon_days: horizonDays,
          model_preference: 'auto',
          history,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`ML forecast service returned HTTP ${response.status}`);
      }

      return (await response.json()) as MLForecastResponse;
    } finally {
      clearTimeout(timeoutTimer);
    }
  }
}
