import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { UserController } from './user.controller.js';
import { requireRole, requireActive } from '../../common/middleware/auth.middleware.js';
import { validate } from '../../common/middleware/validate.middleware.js';

export const rejectOrganisationSchema = {
  body: z.object({
    reason: z.string().optional(),
  }),
  params: z.object({
    id: z.string().min(1, 'Organisation ID is required'),
  }),
};

export const approveOrganisationSchema = {
  params: z.object({
    id: z.string().min(1, 'Organisation ID is required'),
  }),
};

export function createAdminRouter(
  controller: UserController,
  authenticateMiddleware: RequestHandler,
): Router {
  const router = Router();

  // All admin routes strictly require: authentication, admin role, and active status
  router.use(authenticateMiddleware);
  router.use(requireRole('admin'));
  router.use(requireActive);

  router.get('/organisations/pending', controller.getPendingOrganisations);
  router.post(
    '/organisations/:id/approve',
    validate(approveOrganisationSchema),
    controller.approveOrganisation,
  );
  router.post(
    '/organisations/:id/reject',
    validate(rejectOrganisationSchema),
    controller.rejectOrganisation,
  );

  return router;
}
