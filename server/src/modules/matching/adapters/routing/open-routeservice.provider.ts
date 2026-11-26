import type { RoutingProviderPort, RouteEstimate } from '../../ports/routing-provider.port.js';
import type { Logger } from '../../../../common/logger/logger.js';

export interface OpenRouteServiceOptions {
  apiKey?: string;
  timeoutMs?: number;
  dailyLimit?: number;
  fallbackProvider?: RoutingProviderPort;
  logger?: Logger;
}

export class OpenRouteServiceProvider implements RoutingProviderPort {
  private readonly apiKey?: string;
  private readonly timeoutMs: number;
  private readonly dailyLimit: number;
  private readonly fallbackProvider?: RoutingProviderPort;
  private readonly logger?: Logger;

  private currentDay: string = '';
  private dailyCallCount: number = 0;

  constructor(options: OpenRouteServiceOptions = {}) {
    this.apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs ?? 3000;
    this.dailyLimit = options.dailyLimit ?? 2000;
    this.fallbackProvider = options.fallbackProvider;
    this.logger = options.logger;
  }

  async getRoute(
    origin: [number, number],
    destination: [number, number],
  ): Promise<RouteEstimate | null> {
    // If no API key configured, use fallback provider directly
    if (!this.apiKey) {
      return this.fallback(origin, destination);
    }

    // Daily quota rate awareness
    const today = new Date().toISOString().slice(0, 10);
    if (this.currentDay !== today) {
      this.currentDay = today;
      this.dailyCallCount = 0;
    }

    if (this.dailyCallCount >= this.dailyLimit) {
      this.logger?.warn(
        { dailyCallCount: this.dailyCallCount, dailyLimit: this.dailyLimit },
        'OpenRouteService daily rate limit reached; delegating to fallback provider',
      );
      return this.fallback(origin, destination);
    }

    this.dailyCallCount++;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(
        'https://api.openrouteservice.org/v2/directions/driving-car',
        {
          method: 'POST',
          headers: {
            Authorization: this.apiKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            coordinates: [origin, destination],
          }),
          signal: controller.signal,
        },
      );

      clearTimeout(timeoutId);

      if (!response.ok) {
        this.logger?.warn(
          { status: response.status, statusText: response.statusText },
          'OpenRouteService returned error status; delegating to fallback provider',
        );
        return this.fallback(origin, destination);
      }

      const data = (await response.json()) as {
        routes?: Array<{
          summary?: {
            distance?: number;
            duration?: number;
          };
        }>;
      };

      const summary = data.routes?.[0]?.summary;
      if (!summary || typeof summary.distance !== 'number' || typeof summary.duration !== 'number') {
        return this.fallback(origin, destination);
      }

      return {
        distanceMetres: Math.round(summary.distance),
        durationMinutes: Math.max(1, Math.round(summary.duration / 60)),
      };
    } catch (err) {
      clearTimeout(timeoutId);
      this.logger?.warn(
        { err },
        'OpenRouteService request failed or timed out; falling back gracefully',
      );
      return this.fallback(origin, destination);
    }
  }

  private async fallback(
    origin: [number, number],
    destination: [number, number],
  ): Promise<RouteEstimate | null> {
    if (this.fallbackProvider) {
      return this.fallbackProvider.getRoute(origin, destination);
    }
    return null;
  }
}
