import { Router, type RequestHandler } from 'express';
import type { AnalyticsController } from './analytics.controller.js';
import { dateRangeSchema } from './analytics.controller.js';
import { requireRole, requireActive } from '../../common/middleware/auth.middleware.js';
import { validate } from '../../common/middleware/validate.middleware.js';

export function createAnalyticsRouter(
  controller: AnalyticsController,
  authenticateMiddleware: RequestHandler,
): Router {
  const router = Router();

  // All analytics endpoints require authentication and active role
  router.use(authenticateMiddleware);
  router.use(requireRole('admin', 'hospital', 'bloodbank'));
  router.use(requireActive);

  router.get('/dashboard', validate({ query: dateRangeSchema }), controller.getDashboard);
  router.get('/response-rate', validate({ query: dateRangeSchema }), controller.getResponseRate);
  router.get('/time-to-positive', validate({ query: dateRangeSchema }), controller.getTimeToPositive);
  router.get(
    '/candidates-per-fulfilment',
    validate({ query: dateRangeSchema }),
    controller.getCandidatesContacted,
  );
  router.get('/radius-expansion', validate({ query: dateRangeSchema }), controller.getRadiusExpansion);
  router.get('/requests', validate({ query: dateRangeSchema }), controller.getRequestsBreakdown);
  router.get('/donor-distribution', controller.getDonorDistribution);
  router.get('/geographic-coverage', controller.getGeographicCoverage);

  return router;
}
