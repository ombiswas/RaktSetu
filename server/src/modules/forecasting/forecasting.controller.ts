import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ForecastingService } from './forecasting.service.js';

const forecastQuerySchema = z.object({
  horizon: z.coerce.number().int().min(1).max(30).default(7),
  refresh: z.coerce.boolean().default(false),
});

export class ForecastingController {
  constructor(private readonly service: ForecastingService) {}

  getForecasts = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { horizon, refresh } = forecastQuerySchema.parse(req.query);
      const forecast = await this.service.getOrGenerateForecast(horizon, refresh);
      const history = await this.service.getHistoricalDemand(30);

      res.status(200).json({
        forecast,
        history,
      });
    } catch (error) {
      next(error);
    }
  };
}
