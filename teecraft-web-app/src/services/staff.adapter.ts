import { formatPrice, photos } from "../data/products.mock";
import type { ApprovalReasonCode, DesignItem, DesignStatus } from "../domain/design";
import type {
  DesignerPayout,
  DesignerPayoutStatus,
  FaultParty,
  FinancialLedgerEntry,
  LedgerEntryType,
  LedgerPartyType,
  LedgerSettlementStatus,
  PartnerSettlement,
  PartnerSettlementStatus,
  ShipmentRecord,
  ShipmentStatus,
} from "../domain/finance";
import type {
  ApprovalLog,
  ApprovalLogAction,
  PartnerConfig,
  ProductionOrder,
  ProductionOrderStatus,
  WebhookLog,
  WebhookLogStatus,
} from "../domain/fulfillment";
import type { StoreOrder } from "../domain/order";
import type { ReturnRequest, ReturnStatus } from "../domain/return-request";
import type {
  ApiApprovalQueueItem,
  ApiDesignerDesign,
  ApiFinanceOverview,
  ApiProductionOrderRow,
  ApiReturnRecord,
  ApiShipmentRow,
} from "./api.client";
import { buildCatalogArtworkSvg, hashUuidToNumericId, resolveApiMediaUrl } from "./catalog.adapter";

function resolveDesignThumb(key?: string | null): string | null {
  if (!key) return null;
  if (/^https?:\/\//i.test(key)) return key;
  if (key.startsWith("public:")) return resolveApiMediaUrl(`/api/media/${key.slice(7)}`);
  return null;
}

export function mapDbDesignStatusToUi(status: string): DesignStatus {
  switch (status) {
    case "Draft":
      return "Bản nháp";
    case "Submitted":
      return "Chờ duyệt";
    case "UnderReview":
      return "Đang kiểm duyệt";
    case "Published":
      return "Đang bán";
    case "Rejected":
      return "Từ chối";
    case "TakenDown":
      return "Đã gỡ (SHTT)";
    default:
      return "Bản nháp";
  }
}

export function mapApiDesignToUi(row: ApiDesignerDesign, idx = 0): DesignItem {
  const numId = hashUuidToNumericId(row.design_id);
  return {
    id: numId,
    apiDesignId: row.design_id,
    name: row.title,
    category: row.category_name,
    description: row.description || "",
    basePrice: Math.round(Number(row.base_price || 299000)),
    date: new Date(row.updated_at).toLocaleDateString("vi-VN"),
    status: mapDbDesignStatusToUi(row.status),
    versionNo: row.version_no || 1,
    versions: (row.versions || []).map((v) => ({
      versionNo: v.versionNo,
      createdAt: new Date(v.createdAt).toLocaleDateString("vi-VN"),
      resolution: v.resolution,
      dpi: v.dpi,
      note: v.versionNo === row.version_no ? "Phiên bản hiện tại" : "Phiên bản lưu trữ bất biến",
    })),
    image:
      resolveDesignThumb(row.mockup_image_key) ||
      buildCatalogArtworkSvg(row.title, row.category_name, row.designer_name, numId + idx),
    visible: row.status === "Published",
    sales: Number(row.sold_count || 0),
    reason: row.reason_detail || undefined,
    reasonCode: (row.reason_code as ApprovalReasonCode) || undefined,
    designer: row.designer_name,
    license: row.license,
    resolution:
      row.width_px && row.height_px ? `${row.width_px} × ${row.height_px} px` : "3000 × 3600 px",
    dpi: row.dpi || 300,
    fileSha256: row.file_hash || undefined,
    submitted: row.status !== "Draft" ? new Date(row.updated_at).toLocaleString("vi-VN") : undefined,
    placement: row.mockup_id
      ? {
          blankProduct: row.blank_name || "Áo thun Cổ tròn Classic",
          side: row.mockup_placement === "BACK" ? "Mặt sau" : "Mặt trước",
          availableColors: [row.mockup_color || "#22252A"],
          offsetX: Number(row.mockup_offset_x || 0),
          offsetY: Number(row.mockup_offset_y || 0),
          scale: Number(row.mockup_scale || 1),
          rotationDeg: 0,
        }
      : undefined,
  };
}

export function mapApiApprovalToUiDesign(row: ApiApprovalQueueItem, idx = 0): DesignItem {
  const numId = hashUuidToNumericId(row.design_id);
  const mappedStatus =
    row.design_status === "TakenDown"
      ? "Đã gỡ (SHTT)"
      : row.status === "Approved"
        ? "Đang bán"
        : row.status === "Rejected"
          ? "Từ chối"
          : "Chờ duyệt";

  return {
    id: numId,
    apiDesignId: row.design_id,
    apiApprovalId: row.approval_id,
    name: row.title,
    category: "Thiết kế kiểm duyệt",
    tags: row.tags || [],
    description: row.description || "",
    basePrice: Math.round(Number(row.base_price || 299000)),
    date: new Date(row.created_at).toLocaleDateString("vi-VN"),
    status: mappedStatus,
    versionNo: row.version_no || 1,
    image:
      resolveDesignThumb(row.mockup_image_key) ||
      buildCatalogArtworkSvg(row.title, "SHTT Review", row.designer_name, numId + idx),
    visible: mappedStatus === "Đang bán",
    reason: row.reason_detail || undefined,
    reasonCode: (row.reason_code as ApprovalReasonCode) || undefined,
    designer: row.designer_name,
    designerEmail: row.designer_email,
    tier: "Tác giả TeeCraft",
    license: row.license_declaration,
    proof: "Hồ sơ bản quyền khai báo trực tuyến",
    submitted: new Date(row.created_at).toLocaleString("vi-VN"),
    fileSha256: row.file_hash,
    resolution: `${row.width_px} × ${row.height_px} px`,
    dpi: row.dpi,
  };
}

export function mapApiReviewLogToUi(row: {
  approval_log_id: string;
  actor_role: string;
  actor_name: string;
  action: string;
  evidence_url: string | null;
  note: string | null;
  created_at: string;
  design_title: string | null;
  design_id: string | null;
}): ApprovalLog {
  const numId = row.design_id ? hashUuidToNumericId(row.design_id) : 1;
  return {
    id: `AL-${row.approval_log_id.slice(0, 8).toUpperCase()}`,
    designId: numId,
    designCode: row.design_id ? `TC-${row.design_id.slice(0, 6).toUpperCase()}` : "TC-DES",
    designName: row.design_title || "Thiết kế POD",
    action: (row.action as ApprovalLogAction) || "APPROVED",
    reviewer: `${row.actor_name} (${row.actor_role})`,
    evidenceUrl: row.evidence_url || undefined,
    note: row.note || row.action,
    timestamp: new Date(row.created_at).toLocaleString("vi-VN"),
  };
}

export function mapApiPartnerToUi(
  row: {
    partner_id: string;
    name: string;
    code: string;
    api_base_url: string;
    priority: number;
    status: "ACTIVE" | "INACTIVE";
  },
  idx = 0,
): PartnerConfig {
  const adapterClass =
    row.code.includes("247")
      ? "XuongIn247Adapter"
      : row.code.includes("SAIGON") || row.code.includes("SG")
        ? "InNhanhSGAdapter"
        : "PrintHubAdapter";
  return {
    id: row.partner_id,
    apiPartnerId: row.partner_id,
    code: row.code,
    name: row.name,
    adapterClass,
    apiBaseUrl: row.api_base_url,
    createOrderPath: "/api/orders",
    revokePath: "/api/orders/{id}/revoke",
    statusLookupPath: "/api/orders/{id}",
    timeoutSec: 15,
    maxRetries: 3,
    retryIntervalMin: 5,
    signedUrlTtlHours: 24,
    hmacSecretMasked: `whsec_****${String(idx + 1).padStart(2, "0")}`,
    active: row.status === "ACTIVE",
    slaHours: 24 + idx * 12,
    region: idx === 0 ? "TP. Hồ Chí Minh" : idx === 1 ? "Hà Nội" : "Đà Nẵng",
    lastPingStatus: row.status === "ACTIVE" ? "200 OK - Sẵn sàng" : "Tạm ngưng",
  };
}

export function mapApiProductionOrderToUi(row: ApiProductionOrderRow, idx = 0): ProductionOrder {
  const basePoCode = `PO-${row.order_code.replace(/^TC-/, "")}`;
  const poCode = row.is_reprint
    ? `${basePoCode}-RP-${row.production_order_id.slice(0, 4).toUpperCase()}`
    : basePoCode;
  return {
    id: poCode,
    apiProductionOrderId: row.production_order_id,
    revokeReason: row.revoke_reason ?? undefined,
    apiOrderId: row.order_id,
    orderId: row.order_code,
    partnerId: row.partner_id,
    partnerName: row.partner_name,
    partnerOrderId: row.partner_order_id || `PRT-${row.production_order_id.slice(0, 6).toUpperCase()}`,
    status: (row.status as ProductionOrderStatus) || "Pending",
    idempotencyKey: `po-${row.production_order_id.slice(0, 12)}`,
    attemptCount: (row.retry_count || 0) + 1,
    maxAttempts: 4,
    fileSha256: row.production_order_id.slice(0, 12),
    signedUrlExpiresIn: "24h",
    lastError: row.last_error || undefined,
    updatedAt: new Date(row.updated_at).toLocaleString("vi-VN"),
    items: (row.items || []).map((it, li) => ({
      id: `${poCode}-${li + 1}`,
      sku: it.sku,
      productName: it.title,
      color: it.color,
      size: it.size,
      quantity: Number(it.quantity || 1),
      printSide: it.printArea === "BACK" ? "BACK" : "FRONT",
      designId: 1 + ((idx + li) % 24),
      fileSha256: it.fileKey,
      image:
        it.imageUrl && /^https?:\/\//i.test(it.imageUrl)
          ? it.imageUrl
          : photos[(idx + li) % photos.length],
    })),
    history: (row.history || []).map((h) => ({
      id: h.id,
      fromStatus: (h.fromStatus as ProductionOrderStatus) || "NEW",
      toStatus: (h.toStatus as ProductionOrderStatus) || "Pending",
      actor: h.source === "CALLBACK" ? row.partner_name : h.source,
      source:
        h.source === "CALLBACK"
          ? "Inbound Callback"
          : h.source === "OPS"
            ? "Admin Reconciliation"
            : "Outbound Worker",
      note: h.note || "",
      timestamp: new Date(h.createdAt).toLocaleString("vi-VN"),
    })),
  };
}

export function mapApiWebhookLogToUi(
  row: {
    webhook_log_id: string;
    production_order_id: string;
    direction: "OUTBOUND" | "INBOUND";
    event_type: string;
    event_id: string | null;
    idempotency_key: string | null;
    http_status: number | null;
    attempt_no: number;
    status: string;
    created_at: string;
    partner_code: string | null;
  },
  idx: number,
  partners: PartnerConfig[],
): WebhookLog {
  const partner = partners.find((p) => p.code === row.partner_code) || partners[0];
  return {
    id: idx + 1,
    direction: row.direction,
    orderId: row.production_order_id.slice(0, 8),
    productionOrderId: row.production_order_id,
    partnerId: partner?.id || row.partner_code || "PARTNER",
    partnerName: partner?.name || row.partner_code || "Xưởng in",
    eventId: row.event_id || row.webhook_log_id.slice(0, 12),
    idempotencyKey: row.idempotency_key || "—",
    attemptNo: row.attempt_no || 1,
    event: row.event_type,
    endpoint:
      row.direction === "INBOUND"
        ? "POST /api/partner/callback"
        : `${partner?.apiBaseUrl || "http://localhost:4010"}/api/orders`,
    httpStatus: row.http_status ? `${row.http_status}` : "Pending",
    status: (row.status as WebhookLogStatus) || "Success",
    latencyMs: 120,
    hmacValid: row.status !== "Failed",
    timestampSkewSec: 2,
    time: new Date(row.created_at).toLocaleString("vi-VN"),
    headersJson: JSON.stringify(
      { "X-Event-Id": row.event_id || "auto", "Idempotency-Key": row.idempotency_key || "auto" },
      null,
      2,
    ),
    payload: JSON.stringify({ eventType: row.event_type, productionOrderId: row.production_order_id }, null, 2),
    response: JSON.stringify({ httpStatus: row.http_status, status: row.status }, null, 2),
  };
}

export function mapApiShipmentStatusToUi(status: string): ShipmentStatus {
  switch (status) {
    case "PickedUp":
      return "Đã lấy hàng";
    case "InTransit":
      return "Đang vận chuyển";
    case "Delivered":
      return "Giao thành công";
    case "DeliveryFailed":
      return "Giao thất bại";
    default:
      return "Đã tạo vận đơn";
  }
}

export function mapApiShipmentToUi(row: ApiShipmentRow): ShipmentRecord {
  const snap = row.shipping_address_snapshot || {};
  const customerName =
    typeof snap.recipient === "string"
      ? snap.recipient
      : typeof snap.recipient_name === "string"
        ? snap.recipient_name
        : "Khách hàng";
  const latestEvent = row.history?.[0];
  return {
    id: `SHP-${row.order_code.replace(/^TC-/, "")}`,
    apiShipmentId: row.shipment_id,
    apiOrderId: row.order_id,
    orderId: row.order_code,
    customerName,
    carrierCode: (row.carrier_code as ShipmentRecord["carrierCode"]) || "MOCK_3PL",
    carrierName: row.carrier_code === "MOCK_3PL" ? "3PL TeeCraft Express" : row.carrier_code,
    trackingNumber: row.tracking_number,
    orderValue: Number(row.total_amount || 0),
    shippingFee: Number(row.shipping_fee || 30000),
    insuredValue: Number(row.insured_value || 0),
    failedAttempts: Math.min(3, Math.max(0, row.failed_attempts || 0)) as 0 | 1 | 2 | 3,
    status: mapApiShipmentStatusToUi(row.status),
    reshipFee: Number(row.reship_fee || 35000),
    faultParty: (row.fault_party as FaultParty) || undefined,
    lastEventAt: new Date(latestEvent?.occurredAt || row.updated_at).toLocaleString("vi-VN"),
    lastNote:
      latestEvent?.description || row.last_failure_reason || `Vận đơn ${row.tracking_number}`,
  };
}

export function mapApiFinanceToUi(overview: ApiFinanceOverview): {
  ledgerEntries: FinancialLedgerEntry[];
  payouts: DesignerPayout[];
  settlements: PartnerSettlement[];
} {
  const partyLabelMap: Record<LedgerPartyType, string> = {
    PLATFORM: "Sàn TeeCraft",
    FACTORY: "Xưởng in đối tác",
    CARRIER: "Đơn vị vận chuyển",
    DESIGNER: "Nhà thiết kế",
    CUSTOMER: "Khách hàng",
  };

  const ledgerEntries: FinancialLedgerEntry[] = (overview.recentLedger || []).map((row) => ({
    id: row.ledger_entry_id.slice(0, 12),
    orderId: row.order_code,
    partyType: (row.party_type as LedgerPartyType) || "PLATFORM",
    partyLabel: partyLabelMap[(row.party_type as LedgerPartyType) || "PLATFORM"] || row.party_type,
    entryType: row.entry_type as LedgerEntryType,
    direction: row.direction,
    amount: Math.round(Number(row.amount || 0)),
    holdUntil: row.hold_until ? new Date(row.hold_until).toLocaleDateString("vi-VN") : undefined,
    settlementStatus: row.settlement_status as LedgerSettlementStatus,
    note: row.note || row.entry_type,
    createdAt: new Date(row.created_at).toLocaleString("vi-VN"),
  }));

  const payouts: DesignerPayout[] = (overview.payouts || []).map((row) => ({
    id: row.payout_id.slice(0, 12),
    designerName: row.display_name,
    designerHandle: row.email,
    periodMonth: row.period_month,
    grossRoyalty: Math.round(Number(row.gross_royalty || 0)),
    clawbackAmount: Math.round(Number(row.clawback_amount || 0)),
    netAmount: Math.round(Number(row.net_amount || 0)),
    minThreshold: Math.round(Number(row.min_threshold || 200000)),
    status: (row.status as DesignerPayoutStatus) || "Pending",
    bankRef: row.bank_ref || undefined,
    paidAt: row.paid_at ? new Date(row.paid_at).toLocaleString("vi-VN") : undefined,
    note: row.note || "",
  }));

  const settlements: PartnerSettlement[] = (overview.settlements || []).map((row) => ({
    id: row.settlement_id.slice(0, 12),
    partnerType: row.partner_type,
    partnerCode: row.partner_code,
    partnerName: row.partner_code,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    grossPayable: Math.round(Number(row.gross_payable ?? row.gross_amount ?? 0)),
    debitNoteClawback: Math.round(Number(row.debit_note_clawback ?? row.debit_note_amount ?? 0)),
    carrierClaimRecovered: Math.round(Number(row.carrier_claim_recovered ?? row.claim_amount ?? 0)),
    netPayable: Math.round(Number(row.net_payable || 0)),
    status: (row.status as PartnerSettlementStatus) || "Draft",
    note: row.note || "",
  }));

  return { ledgerEntries, payouts, settlements };
}

export function mapApiReturnRecordToAdminUi(row: ApiReturnRecord, idx = 0): ReturnRequest {
  const statusMap: Record<string, ReturnStatus> = {
    Submitted: "Mới gửi",
    UnderReview: "Đang xét duyệt",
    Approved: "Đã duyệt",
    Rejected: "Từ chối",
    Refunding: "Đang hoàn tiền",
    Refunded: "Đã hoàn tiền",
    Closed: "Đã đóng",
  };
  return {
    id: idx + 1,
    apiReturnRequestId: row.return_request_id,
    apiOrderId: row.order_id,
    apiEvidenceIds: (row.evidences || []).map((ev) => ev.evidence_id),
    code: `#RT-${row.return_request_id.slice(0, 8).toUpperCase()}`,
    orderId: row.order_code,
    itemName: row.item_summary || row.order_code,
    customer: row.customer_email,
    phone: "",
    email: row.customer_email,
    reasonCode: row.reason_code,
    reason: row.reason_code,
    detail: row.reason_detail,
    solution: row.resolution_type === "REPRINT" ? "In lại (Reprint)" : "Hoàn tiền",
    date: new Date(row.created_at).toLocaleDateString("vi-VN"),
    image:
      row.item_image_url && /^https?:\/\//i.test(row.item_image_url)
        ? row.item_image_url
        : photos[idx % photos.length],
    evidenceName:
      row.evidences?.length > 0
        ? `${row.evidences.length} tệp (${row.evidences[0].file_key.split("/").pop() || "evidence"})`
        : "Không có tệp",
    status: statusMap[row.status] || "Đang xét duyệt",
    faultParty: (row.fault_party as FaultParty) || undefined,
    refundAmount: Math.round(Number(row.total_amount || 0)),
    isDL07: row.reason_code === "COPYRIGHT_TAKEDOWN",
    adminReason: row.reject_reason || undefined,
  };
}

export function mapApiAdminOrderToStoreOrder(
  row: {
    order_id: string;
    order_code: string;
    total_amount: string;
    status: string;
    shipping_address_snapshot: Record<string, unknown>;
    created_at: string;
    customer_name: string;
    customer_email: string;
    customer_phone: string | null;
    payment_status: string | null;
    gateway: string | null;
  },
): StoreOrder {
  const snap = row.shipping_address_snapshot || {};
  const recipient = typeof snap.recipient === "string" ? snap.recipient : row.customer_name;
  const phone = typeof snap.phone === "string" ? snap.phone : row.customer_phone || "";
  const address =
    typeof snap.address === "string"
      ? snap.address
      : [snap.street, snap.ward, snap.district, snap.province].filter(Boolean).join(", ");
  const total = Math.round(Number(row.total_amount || 0));

  const statusText: Record<string, string> = {
    Created: "Chờ thanh toán",
    PendingPayment: "Chờ thanh toán",
    Approved: "Đã duyệt",
    InProduction: "Đang in",
    Packed: "Đã đóng gói",
    Shipping: "Đang giao",
    Completed: "Hoàn tất",
    Canceled: "Đã hủy",
    Refunded: "Đã hoàn tiền",
  };
  const payText: Record<string, string> = {
    Success: "Thành công",
    Failed: "Thất bại",
    Timeout: "Chờ đối soát",
    Refunded: "Đã hoàn tiền",
  };
  const gwText =
    row.gateway === "MOMO"
      ? "MoMo"
      : row.gateway === "VIETQR"
        ? "VietQR"
        : row.gateway === "COD"
          ? "COD"
          : "VNPay";

  return {
    id: row.order_code,
    apiOrderId: row.order_id,
    customer: recipient,
    phone,
    email: row.customer_email,
    address,
    contact: `${phone} - ${address}`,
    product: `Đơn ${row.order_code}`,
    quantity: 1,
    value: formatPrice(total),
    total,
    payment: (row.payment_status && payText[row.payment_status]) || (row.gateway === "COD" ? "Thu hộ khi nhận (COD)" : "Chờ thanh toán"),
    paymentStatus: (row.payment_status as StoreOrder["paymentStatus"]) || "Pending",
    paymentMethod: gwText,
    shippingMethod: "Giao hàng tiêu chuẩn",
    status: statusText[row.status] || row.status,
    date: new Date(row.created_at).toLocaleString("vi-VN"),
    lines: [],
  };
}
