import { Router, type RequestHandler } from 'express';
import { requireRole, requireActive } from '../../common/middleware/auth.middleware.js';
import type { ForecastingController } from './forecasting.controller.js';

export function createForecastingRoutes(
  controller: ForecastingController,
  authenticateMiddleware: RequestHandler,
): Router {
  const router = Router();

  // Accessible to hospital, bloodbank, and admin
  router.get(
    '/',
    authenticateMiddleware,
    requireRole('hospital', 'bloodbank', 'admin'),
    requireActive,
    controller.getForecasts,
  );

  return router;
}
