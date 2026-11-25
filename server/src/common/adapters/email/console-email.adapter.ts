import type { EmailSenderPort, SendEmailOptions } from '../../ports/email-sender.port.js';
import type { Logger } from '../../logger/logger.js';

export class ConsoleEmailSenderAdapter implements EmailSenderPort {
  constructor(private readonly logger: Logger) {}

  async send(options: SendEmailOptions): Promise<void> {
    this.logger.info(
      {
        to: options.to,
        subject: options.subject,
        text: options.text,
      },
      '[DEV/TEST Email Output] Email dispatch simulated via ConsoleEmailSenderAdapter',
    );
  }
}
