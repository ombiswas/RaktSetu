import type { EmailSenderPort, SendEmailOptions } from '../../ports/email-sender.port.js';
import type { Logger } from '../../logger/logger.js';

export class BrevoEmailSenderAdapter implements EmailSenderPort {
  constructor(
    private readonly apiKey: string,
    private readonly senderEmail: string,
    private readonly logger: Logger,
  ) {}

  async send(options: SendEmailOptions): Promise<void> {
    const payload = {
      sender: { email: this.senderEmail, name: 'RaktSetu' },
      to: [{ email: options.to }],
      subject: options.subject,
      textContent: options.text,
      ...(options.html ? { htmlContent: options.html } : {}),
    };

    try {
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-key': this.apiKey,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorText = await response.text();
        this.logger.error({ status: response.status, errorText }, 'Brevo email dispatch failed');
        throw new Error(`Brevo email dispatch failed with status ${response.status}`);
      }

      this.logger.info(
        { to: options.to, subject: options.subject },
        'Brevo email successfully dispatched',
      );
    } catch (error) {
      this.logger.error({ err: error, to: options.to }, 'Unexpected error dispatching Brevo email');
      throw error;
    }
  }
}
