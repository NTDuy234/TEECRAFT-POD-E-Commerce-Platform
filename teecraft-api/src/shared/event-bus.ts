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

  on<K extends keyof DomainEvents>(
    event: K,
    handler: (payload: DomainEvents[K]) => void | Promise<void>,
  ) {
    this.emitter.on(event, (payload: DomainEvents[K]) => {
      Promise.resolve(handler(payload)).catch((err) => {
        console.error(`[EventBus] Handler error for ${String(event)}:`, err);
      });
    });
  }

  emit<K extends keyof DomainEvents>(event: K, payload: DomainEvents[K]) {
    this.emitter.emit(event, payload);
  }
}

export const eventBus = new TypedEventBus();
