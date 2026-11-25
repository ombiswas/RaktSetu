export interface SendEmailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailSenderPort {
  send(options: SendEmailOptions): Promise<void>;
}
