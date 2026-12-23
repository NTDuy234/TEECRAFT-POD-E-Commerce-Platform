// Inter-Module Application Ports & Strategy Interfaces (01_UNIFIED_CONTRACTS_AND_MATRIX.md)

export type ApprovalRequestPayload = {
  designId: string;
  designVersionId: string;
  versionNo: number;
  fileKey: string;
  fileHash: string;
  dpi: number;
  widthPx: number;
  heightPx: number;
  title: string;
  tags: string[];
  license: string;
  submitterUserId: string;
};

export interface IModerationGateway {
  submitDesignForApproval(payload: ApprovalRequestPayload): Promise<{ approvalId: string }>;
}

export interface ICatalogSyncPort {
  publishDesignToCatalog(input: {
    designId: string;
    versionId: string;
    mockupId: string;
    blankProductId: string;
    title: string;
    basePrice: number;
    publishedAt: string;
  }): Promise<void>;
  takedownCatalogProduct(designId: string): Promise<void>;
}

export interface IOrderProductionStatusPort {
  syncProductionStatus(
    orderId: string,
    nextStatus: "InProduction" | "Packed",
  ): Promise<void>;
  markOrderCanceledByRevoke(orderId: string): Promise<void>;
}

export interface IOrderRevokePort {
  requestFactoryReview(orderId: string, userId: string, reason: string): Promise<boolean>;
  decideFactoryReview(orderId: string, productionId: string, userId: string, accept: boolean): Promise<string>;
  revokeOrder(
    orderId: string,
    reason: string,
    actorLabel?: string,
  ): Promise<{ revoked: boolean; productionOrderId?: string; status: string }>;
}

export interface IOrderAfterSalesPort {
  syncAfterSalesStatus(
    orderId: string,
    nextStatus: "Shipping" | "Completed" | "Refunded",
  ): Promise<void>;
}

export interface IOrderReprintPort {
  createAndEnqueueReprintOrder(input: {
    orderId: string;
    returnRequestId: string;
    faultParty: "FACTORY" | "CARRIER" | "DESIGNER_TEECRAFT" | "CUSTOMER";
  }): Promise<{ productionOrderId: string; partnerCode: string; status: string }>;
}

export interface IPaymentRefundPort {
  executeRefund(input: {
    refundId?: string;
    returnRequestId: string | null;
    refundSource: "RETURN_REQUEST" | "ORDER_CANCEL" | "ORDER_REJECTED" | "COPYRIGHT_TAKEDOWN";
    orderId: string;
    paymentId: string;
    idempotencyKey: string;
    refundType: "FULL" | "PARTIAL";
    amount: number;
    faultParty?: "FACTORY" | "CARRIER" | "DESIGNER_TEECRAFT" | "CUSTOMER" | null;
    processedByUserId?: string;
  }): Promise<{
    refundId: string;
    status: "Processing" | "Succeeded" | "Failed";
    gatewayRefundTxnId: string | null;
    fullOrderRefunded: boolean;
  }>;
}

// Strategy Pattern Interfaces (NFR-10)
export interface IPaymentGateway {
  readonly code: "VNPAY" | "MOMO" | "VIETQR" | "COD" | "MOCK_SANDBOX";
  createPayment(input: {
    orderId: string;
    orderCode: string;
    amount: number;
    idempotencyKey: string;
    returnUrl?: string;
  }): Promise<{ paymentUrl: string; qrPayload?: string; gatewayRef: string }>;
  verifyIpnSignature(payload: Record<string, unknown>, signature: string): boolean;
  refundTransaction(input: {
    gatewayTxnId: string;
    amount: number;
    idempotencyKey: string;
    refundType: "FULL" | "PARTIAL";
  }): Promise<{ ok: boolean; gatewayRefundTxnId?: string; error?: string; raw: Record<string, unknown> }>;
}

export interface IPartnerAdapter {
  readonly code: string;
  sendOrder(
    partner: {
      partnerId: string;
      apiBaseUrl: string;
      createOrderPath: string;
      outboundCredential: string;
    },
    payload: Record<string, unknown>,
    idempotencyKey: string,
    timeoutMs: number,
  ): Promise<{ ok: boolean; httpStatus: number; partnerOrderId?: string; raw: unknown; error?: string }>;
  lookupOrder(
    partner: {
      apiBaseUrl: string;
      statusLookupPath: string | null;
      outboundCredential: string;
    },
    lookupId: string,
    timeoutMs: number,
  ): Promise<{ found: boolean; status?: string; partnerOrderId?: string; raw?: unknown }>;
  revokeOrder(
    partner: {
      apiBaseUrl: string;
      revokePath: string;
      outboundCredential: string;
    },
    partnerOrderId: string,
    payload: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<{ ok: boolean; httpStatus: number; raw: unknown }>;
}

export interface I3PLAdapter {
  readonly carrierCode: "MOCK_3PL" | "GHN" | "GHTK";
  createShipment(input: {
    orderId: string;
    orderCode: string;
    shippingAddressSnapshot: Record<string, unknown>;
    insuredValue: number;
    items: Array<{ sku: string; quantity: number }>;
  }): Promise<{ trackingNumber: string; trackingUrl: string }>;
}
