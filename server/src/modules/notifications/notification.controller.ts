import type { Request, Response } from 'express';
import type { NotificationWorkflowService } from './notification-workflow.service.js';
import { asyncHandler } from '../../common/middleware/async-handler.js';
import { z } from 'zod';

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

export class NotificationController {
  constructor(private readonly workflowService: NotificationWorkflowService) {}

  getDonorNotifications = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const notifications = await this.workflowService.getDonorNotifications(userId);
    res.json({ data: notifications });
  });

  acceptNotification = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const notificationId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const result = await this.workflowService.acceptNotification(userId, notificationId);
    res.json({
      message: 'Donation request accepted successfully. Hospital has been provided your contact details.',
      data: result,
    });
  });

  declineNotification = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const notificationId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const result = await this.workflowService.declineNotification(userId, notificationId);
    res.json({
      message: 'Donation request declined.',
      data: result,
    });
  });

  savePushSubscription = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const validated = pushSubscriptionSchema.parse(req.body);
    const subscription = await this.workflowService.registerPushSubscription(userId, validated);
    res.status(201).json({
      message: 'Push subscription registered successfully',
      data: subscription,
    });
  });

  getHospitalLiveStatus = asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const requestId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const summary = await this.workflowService.getLiveStatus(userId, requestId);
    res.json({ data: summary });
  });
}
