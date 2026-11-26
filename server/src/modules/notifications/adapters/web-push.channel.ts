import * as webpush from 'web-push';
import type { NotificationChannelPort, NotificationPayload } from '../ports/notification-channel.port.js';
import type { PushSubscriptionRepository } from '../push-subscription.repository.js';
import type { Logger } from 'pino';

export interface WebPushConfig {
  publicKey?: string;
  privateKey?: string;
  subject?: string;
}

export class WebPushChannel implements NotificationChannelPort {
  readonly channelName = 'web_push' as const;
  private isConfigured = false;

  constructor(
    private readonly subscriptionRepo: PushSubscriptionRepository,
    config: WebPushConfig,
    private readonly logger?: Logger,
  ) {
    if (config.publicKey && config.privateKey) {
      webpush.setVapidDetails(
        config.subject || 'mailto:admin@raktsetu.org',
        config.publicKey,
        config.privateKey,
      );
      this.isConfigured = true;
    }
  }

  async send(userId: string, payload: NotificationPayload): Promise<boolean> {
    if (!this.isConfigured) {
      this.logger?.debug('WebPush channel unconfigured (no VAPID keys), skipping push dispatch');
      return false;
    }

    const subscriptions = await this.subscriptionRepo.findByUserId(userId);
    if (!subscriptions || subscriptions.length === 0) {
      return false;
    }

    let atLeastOneSuccess = false;

    for (const sub of subscriptions) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: sub.keys,
          },
          JSON.stringify(payload),
        );
        atLeastOneSuccess = true;
      } catch (err: unknown) {
        const error = err as { statusCode?: number; message?: string };
        this.logger?.warn(
          { endpoint: sub.endpoint, statusCode: error.statusCode },
          'Failed to send web push notification',
        );

        // Cleanup expired / unsubscribed endpoints (404 Not Found or 410 Gone)
        if (error.statusCode === 404 || error.statusCode === 410) {
          this.logger?.info({ endpoint: sub.endpoint }, 'Cleaning up expired push subscription');
          await this.subscriptionRepo.deleteByEndpoint(sub.endpoint);
        }
      }
    }

    return atLeastOneSuccess;
  }
}
