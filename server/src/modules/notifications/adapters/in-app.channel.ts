import type { NotificationChannelPort, NotificationPayload } from '../ports/notification-channel.port.js';
import type { Logger } from 'pino';

export class InAppChannel implements NotificationChannelPort {
  readonly channelName = 'in_app' as const;

  constructor(private readonly logger?: Logger) {}

  async send(userId: string, payload: NotificationPayload): Promise<boolean> {
    this.logger?.debug({ userId, payload }, 'InApp notification recorded');
    return true;
  }
}
