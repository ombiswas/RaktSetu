import type { DomainEvent, EventBusPort, EventHandler } from '../../ports/event-bus.port.js';
import type { Logger } from '../../logger/logger.js';

export class InMemoryEventBusAdapter implements EventBusPort {
  private readonly handlers = new Map<string, Set<EventHandler<DomainEvent>>>();

  constructor(private readonly logger?: Logger) {}

  async publish<T extends DomainEvent>(event: T): Promise<void> {
    this.logger?.debug({ eventName: event.eventName }, 'EventBus: publishing domain event');
    const registered = this.handlers.get(event.eventName);
    if (!registered || registered.size === 0) {
      return;
    }

    const promises = Array.from(registered).map(async (handler) => {
      try {
        await handler(event);
      } catch (err) {
        this.logger?.error({ err, eventName: event.eventName }, 'EventBus: handler failed');
      }
    });

    await Promise.all(promises);
  }

  subscribe<T extends DomainEvent>(eventName: string, handler: EventHandler<T>): void {
    if (!this.handlers.has(eventName)) {
      this.handlers.set(eventName, new Set());
    }
    this.handlers.get(eventName)!.add(handler as EventHandler<DomainEvent>);
  }

  unsubscribe<T extends DomainEvent>(eventName: string, handler: EventHandler<T>): void {
    const registered = this.handlers.get(eventName);
    if (registered) {
      registered.delete(handler as EventHandler<DomainEvent>);
    }
  }
}
