export interface DomainEvent {
  eventName: string;
  occurredAt: Date;
}

export type EventHandler<T extends DomainEvent> = (event: T) => Promise<void> | void;

export interface EventBusPort {
  publish<T extends DomainEvent>(event: T): Promise<void>;
  subscribe<T extends DomainEvent>(eventName: string, handler: EventHandler<T>): void;
  unsubscribe<T extends DomainEvent>(eventName: string, handler: EventHandler<T>): void;
}
