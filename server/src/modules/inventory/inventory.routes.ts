import { Router, type RequestHandler } from 'express';
import type { InventoryController } from './inventory.controller.js';
import { recordMovementSchema, setThresholdSchema, ledgerFilterSchema } from './inventory.controller.js';
import { requireRole, requireActive } from '../../common/middleware/auth.middleware.js';
import { validate } from '../../common/middleware/validate.middleware.js';

export function createInventoryRouter(
  controller: InventoryController,
  authenticateMiddleware: RequestHandler,
): Router {
  const router = Router();

  // All inventory operations require authentication and active institutional / admin role
  router.use(authenticateMiddleware);
  router.use(requireRole('hospital', 'bloodbank', 'admin'));
  router.use(requireActive);

  router.get('/summary', controller.getSummary);
  router.get(
    '/ledger',
    validate({ query: ledgerFilterSchema }),
    controller.getLedger,
  );
  router.post(
    '/movement',
    validate({ body: recordMovementSchema }),
    controller.recordMovement,
  );
  router.put(
    '/threshold',
    validate({ body: setThresholdSchema }),
    controller.setThreshold,
  );

  return router;
}
