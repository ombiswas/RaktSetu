export interface NotificationPayload {
  title: string;
  body: string;
  data?: Record<string, unknown>;
}

export interface NotificationChannelPort {
  readonly channelName: 'in_app' | 'email' | 'web_push';
  send(userId: string, payload: NotificationPayload): Promise<boolean>;
}
