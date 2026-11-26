import type { NotificationChannelPort, NotificationPayload } from '../ports/notification-channel.port.js';
import type { EmailSenderPort } from '../../../common/ports/email-sender.port.js';
import type { UserModel } from '../../users/user.model.js';
import type { Logger } from 'pino';

export class EmailChannel implements NotificationChannelPort {
  readonly channelName = 'email' as const;

  constructor(
    private readonly emailSender: EmailSenderPort,
    private readonly userModel: typeof UserModel,
    private readonly logger?: Logger,
  ) {}

  async send(userId: string, payload: NotificationPayload): Promise<boolean> {
    try {
      const user = await this.userModel.findById(userId).select('email').lean();
      if (!user?.email) {
        this.logger?.warn({ userId }, 'Email channel skipped: user email not found');
        return false;
      }

      await this.emailSender.send({
        to: user.email,
        subject: payload.title,
        text: payload.body,
        html: `<p><strong>${payload.title}</strong></p><p>${payload.body}</p>`,
      });
      return true;
    } catch (err) {
      this.logger?.error({ err, userId }, 'Failed to send email notification');
      return false;
    }
  }
}
