import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import type { BloodRequestController } from './blood-request.controller.js';
import { requireRole, requireActive } from '../../common/middleware/auth.middleware.js';
import { validate } from '../../common/middleware/validate.middleware.js';

export const createBloodRequestSchema = {
  body: z.object({
    bloodGroup: z.enum(['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+']),
    component: z.enum(['whole_blood', 'prbc']),
    unitsNeeded: z.number().int().min(1, 'At least 1 unit required').max(20, 'Maximum 20 units per request'),
    urgency: z.enum(['critical', 'urgent', 'standard']),
    neededBy: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?/)),
    location: z
      .object({
        type: z.literal('Point').default('Point'),
        coordinates: z.tuple([
          z.number().min(-180).max(180), // Longitude
          z.number().min(-90).max(90), // Latitude
        ]),
      })
      .optional(),
  }),
};

export const listBloodRequestsSchema = {
  query: z.object({
    status: z
      .enum([
        'created',
        'matching',
        'notifying',
        'partially_fulfilled',
        'fulfilled',
        'cancelled',
        'expired',
      ])
      .optional(),
    bloodGroup: z.enum(['O-', 'O+', 'B-', 'B+', 'A-', 'A+', 'AB-', 'AB+']).optional(),
    urgency: z.enum(['critical', 'urgent', 'standard']).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).optional(),
  }),
};

export const requestIdParamSchema = {
  params: z.object({
    id: z.string().min(1, 'Request ID is required'),
  }),
};

export function createBloodRequestRouter(
  controller: BloodRequestController,
  authenticateMiddleware: RequestHandler,
): Router {
  const router = Router();

  // Rate limiter for resource-intensive matching operations
  const requestCreationLimiter = rateLimit({
    windowMs: 10 * 60 * 1000, // 10 minutes
    max: 20, // 20 requests per 10 minutes
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Too many blood requests created in a short period, please try again later.',
        requestId: 'unknown',
      },
    },
  });

  // All endpoints require authentication, hospital role, and active status
  router.use(authenticateMiddleware);
  router.use(requireRole('hospital'));
  router.use(requireActive);

  router.post(
    '/',
    requestCreationLimiter,
    validate(createBloodRequestSchema),
    controller.createRequest,
  );
  router.get('/', validate(listBloodRequestsSchema), controller.listRequests);
  router.get('/:id', validate(requestIdParamSchema), controller.getRequestById);
  router.get('/:id/match-runs', validate(requestIdParamSchema), controller.getMatchRuns);
  router.post('/:id/cancel', validate(requestIdParamSchema), controller.cancelRequest);
  router.post('/:id/close', validate(requestIdParamSchema), controller.closeRequest);

  return router;
}
