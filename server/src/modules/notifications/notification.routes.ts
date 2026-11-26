import { Router, type RequestHandler } from 'express';
import type { NotificationController } from './notification.controller.js';
import { requireRole, requireActive } from '../../common/middleware/auth.middleware.js';

export function createNotificationRouter(
  controller: NotificationController,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  // Donor inbox and response actions
  router.get(
    '/notifications',
    authenticate,
    requireRole('donor'),
    requireActive,
    controller.getDonorNotifications,
  );

  router.post(
    '/notifications/:id/accept',
    authenticate,
    requireRole('donor'),
    requireActive,
    controller.acceptNotification,
  );

  router.post(
    '/notifications/:id/decline',
    authenticate,
    requireRole('donor'),
    requireActive,
    controller.declineNotification,
  );

  router.post(
    '/notifications/push-subscription',
    authenticate,
    requireActive,
    controller.savePushSubscription,
  );

  // Hospital live status polling
  router.get(
    '/blood-requests/:id/live-status',
    authenticate,
    requireRole('hospital'),
    requireActive,
    controller.getHospitalLiveStatus,
  );

  return router;
}
