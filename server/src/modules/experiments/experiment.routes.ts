import { Router, type RequestHandler } from 'express';
import { requireRole, requireActive } from '../../common/middleware/auth.middleware.js';
import type { ExperimentController } from './experiment.controller.js';

export function createExperimentRoutes(
  controller: ExperimentController,
  authenticateMiddleware: RequestHandler,
): Router {
  const router = Router();

  router.use(authenticateMiddleware);
  router.use(requireActive);
  router.use(requireRole('admin'));

  router.get('/results', controller.getResults);
  router.post('/run', controller.runSimulation);
  router.get('/sensitivity', controller.getSensitivity);
  router.get('/export/csv', controller.exportCSV);

  return router;
}
