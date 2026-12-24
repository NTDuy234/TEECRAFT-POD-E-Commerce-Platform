import { EventEmitter } from "node:events";

export type DomainEvents = {
  "approval.approved": {
    designId: string;
    designVersionId: string;
  };
  "approval.rejected": {
    designId: string;
    designVersionId: string;
    reasonCode: string;
    reasonDetail: string;
  };
  "design.takedown": {
    designId: string;
    designVersionId: string;
    reasonCode: string;
    evidenceUrl?: string;
  };
  "order.approved": {
    orderId: string;
    orderCode: string;
    shippingAddressRef: string;
  };
  "production.order.packed": {
    productionOrderId: string;
    partnerOrderId: string | null;
    orderId: string;
    orderCode: string;
    packedAt: string;
  };
};

class TypedEventBus {
  private readonly emitter = new EventEmitter();
  private readonly asyncHandlers = new Map<
    keyof DomainEvents,
    Array<(payload: never) => void | Promise<void>>
  >();

  on<K extends keyof DomainEvents>(
    event: K,
    handler: (payload: DomainEvents[K]) => void | Promise<void>,
  ) {
    const list = this.asyncHandlers.get(event) || [];
    list.push(handler as (payload: never) => void | Promise<void>);
    this.asyncHandlers.set(event, list);

    this.emitter.on(event, (payload: DomainEvents[K]) => {
      Promise.resolve(handler(payload)).catch((err) => {
        console.error(`[EventBus] Handler error for ${String(event)}:`, err);
      });
    });
  }

  emit<K extends keyof DomainEvents>(event: K, payload: DomainEvents[K]) {
    this.emitter.emit(event, payload);
  }

  async emitAsync<K extends keyof DomainEvents>(event: K, payload: DomainEvents[K]) {
    const handlers = this.asyncHandlers.get(event) || [];
    await Promise.all(
      handlers.map(async (handler) => {
        try {
          await handler(payload as never);
        } catch (err) {
          console.error(`[EventBus] Handler error for ${String(event)}:`, err);
        }
      }),
    );
  }
}

export const eventBus = new TypedEventBus();
