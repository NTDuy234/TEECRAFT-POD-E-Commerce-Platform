import type { ApprovalReasonCode } from "./design";

/** 8 trạng thái chuẩn ProductionOrder (Biên bản 18/11 Mục A3) */
export const PRODUCTION_ORDER_STATUSES = [
  "Pending",
  "Sending",
  "Acknowledged",
  "Retrying",
  "FailedFinal",
  "InProduction",
  "Packed",
  "Revoked",
] as const;

export type ProductionOrderStatus = (typeof PRODUCTION_ORDER_STATUSES)[number];

/** 5 hành động chuẩn bảng append-only approval_logs */
export type ApprovalLogAction = "SUBMITTED" | "APPROVED" | "REJECTED" | "RESUBMITTED" | "TAKEDOWN";

/** 4 trạng thái chuẩn bảng webhook_logs */
export const WEBHOOK_LOG_STATUSES = ["Pending", "Success", "Failed", "PendingRetry"] as const;
export type WebhookLogStatus = (typeof WEBHOOK_LOG_STATUSES)[number];

export type ApprovalLog = {
  id: string;
  designId: number;
  designCode: string;
  designName: string;
  action: ApprovalLogAction;
  reviewer: string;
  reasonCode?: ApprovalReasonCode;
  evidenceUrl?: string;
  note: string;
  timestamp: string;
};

export type PartnerConfig = {
  id: string;
  apiPartnerId?: string;
  code: string;
  name: string;
  adapterClass: "PrintHubAdapter" | "XuongIn247Adapter" | "InNhanhSGAdapter";
  apiBaseUrl: string;
  createOrderPath: string;
  revokePath: string;
  statusLookupPath: string;
  timeoutSec: 15;
  maxRetries: 3;
  retryIntervalMin: 5;
  signedUrlTtlHours: 24;
  hmacSecretMasked: string;
  active: boolean;
  slaHours: number;
  region: string;
  lastPingStatus: string;
};

export type ProductionItem = {
  id: string;
  sku: string;
  productName: string;
  color: string;
  size: string;
  quantity: number;
  printSide: "FRONT" | "BACK" | "FRONT + BACK";
  designId: number;
  fileSha256: string;
  image: string;
};

export type ProductionStatusHistory = {
  id: string;
  fromStatus: ProductionOrderStatus | "NEW";
  toStatus: ProductionOrderStatus;
  actor: string;
  source: "P2 Event" | "Outbound Worker" | "Inbound Callback" | "Admin Reconciliation" | "Admin Takedown";
  note: string;
  reconciliationEvidence?: string;
  timestamp: string;
};

export type ProductionOrder = {
  id: string;
  apiProductionOrderId?: string;
  apiOrderId?: string;
  orderId: string;
  partnerId: string;
  partnerName: string;
  partnerOrderId: string;
  status: ProductionOrderStatus;
  idempotencyKey: string;
  attemptCount: number;
  maxAttempts: 4;
  fileSha256: string;
  signedUrlExpiresIn: "24h";
  lastError?: string;
  revokeConflict409?: boolean;
  revokeReason?: string;
  takenDownImpact?: boolean;
  lateCallbackBlocked?: boolean;
  isDelayed?: boolean;
  updatedAt: string;
  items: ProductionItem[];
  history: ProductionStatusHistory[];
};

export type WebhookLog = {
  id: number;
  direction: "OUTBOUND" | "INBOUND";
  orderId: string;
  productionOrderId: string;
  partnerId: string;
  partnerName: string;
  eventId: string;
  idempotencyKey: string;
  attemptNo: number;
  event: string;
  endpoint: string;
  httpStatus: string;
  status: WebhookLogStatus;
  latencyMs: number;
  hmacValid: boolean;
  timestampSkewSec: number;
  isDuplicateNoop?: boolean;
  time: string;
  headersJson: string;
  payload: string;
  response: string;
};
