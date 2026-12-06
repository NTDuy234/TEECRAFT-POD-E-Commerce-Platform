import type {
  PartnerConfig,
  ProductionOrder,
  ProductionOrderStatus,
  WebhookLog,
} from "../domain/fulfillment";
import type { StoreOrder } from "../domain/order";

export function formatNowTimestamp(now = new Date()) {
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const yyyy = now.getFullYear();
  const time = now.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  return `${dd}/${mm}/${yyyy} · ${time}`;
}

export function buildPartnerEndpoint(
  partner: PartnerConfig,
  kind: "create" | "revoke" | "lookup",
  partnerOrderId = "PENDING",
) {
  const rawPath =
    kind === "create"
      ? partner.createOrderPath
      : kind === "revoke"
        ? partner.revokePath
        : partner.statusLookupPath;
  return `${partner.apiBaseUrl}${rawPath.replace("{id}", partnerOrderId)}`;
}

export function createProductionOrderFromStoreOrder(
  order: StoreOrder,
  current: ProductionOrder[],
  partner: PartnerConfig,
  now = new Date(),
): ProductionOrder {
  const ts = formatNowTimestamp(now);
  const seq = 843 + current.length;
  const poId = `PO-2026-${String(seq).padStart(4, "0")}`;
  const firstLine = order.lines[0];
  const sha = `a7f9c210e48b3d901c5176b10a6d83961dd3c1ac88b59b2dc327${String(seq).padStart(4, "0")}`;

  return {
    id: poId,
    orderId: order.id,
    partnerId: partner.id,
    partnerName: partner.name,
    partnerOrderId: "Chưa cấp",
    status: "Pending",
    idempotencyKey: `idem-${poId.toLowerCase()}-v1`,
    attemptCount: 0,
    maxAttempts: 4,
    fileSha256: sha,
    signedUrlExpiresIn: "24h",
    updatedAt: ts,
    items: order.lines.map((line, idx) => ({
      id: `PI-${seq}-${idx + 1}`,
      sku: `TC-TEE-${line.size}`,
      productName: line.name,
      color: line.color,
      size: line.size,
      quantity: line.quantity,
      printSide: "FRONT",
      designId: line.productId,
      fileSha256: sha.slice(0, 16),
      image: line.image,
    })),
    history: [
      {
        id: `PSH-${seq}-1`,
        fromStatus: "NEW",
        toStatus: "Pending",
        actor: "P2 Order.Paid Listener",
        source: "P2 Event",
        note: `Pre-flight đạt (${firstLine?.name || order.product}). Chờ Outbound Worker gửi ${partner.name}.`,
        timestamp: ts,
      },
    ],
  };
}

export function mapProductionStatusToStoreStatus(poStatus: ProductionOrderStatus): string | null {
  switch (poStatus) {
    case "Pending":
    case "Sending":
    case "Acknowledged":
    case "Retrying":
    case "FailedFinal":
      return "Chờ sản xuất";
    case "InProduction":
      return "Đang sản xuất";
    case "Packed":
      return "Đã đóng gói";
    case "Revoked":
      return "Đã hủy";
    default:
      return null;
  }
}

export function nextProductionStatus(status: string) {
  const stages = [
    "Chờ sản xuất",
    "Đang sản xuất",
    "Đã đóng gói",
    "Đang vận chuyển",
    "Giao thành công",
  ];
  const currentIndex = stages.indexOf(status);
  return stages[Math.min(Math.max(currentIndex, 0) + 1, stages.length - 1)];
}

export function buildOutboundLog(params: {
  logs: WebhookLog[];
  po: ProductionOrder;
  partner: PartnerConfig;
  event: "CREATE_PRODUCTION_ORDER" | "REVOKE_ORDER" | "STATUS_LOOKUP";
  kind: "create" | "revoke" | "lookup";
  httpStatus: string;
  status: WebhookLog["status"];
  latencyMs: number;
  responseObj: Record<string, unknown>;
}): WebhookLog {
  const { logs, po, partner, event, kind, httpStatus, status, latencyMs, responseObj } = params;
  const ts = formatNowTimestamp();
  const method = kind === "lookup" ? "GET" : "POST";
  const url = buildPartnerEndpoint(
    partner,
    kind,
    po.partnerOrderId !== "Chưa cấp" ? po.partnerOrderId : po.id,
  );
  const nextAttempt = kind === "lookup" ? po.attemptCount : Math.min(po.attemptCount + 1, 4);

  return {
    id: Math.max(...logs.map((l) => l.id), 0) + 1,
    direction: "OUTBOUND",
    orderId: po.orderId,
    productionOrderId: po.id,
    partnerId: partner.id,
    partnerName: partner.name,
    eventId: `out_${partner.code.toLowerCase()}_${Date.now().toString().slice(-6)}`,
    idempotencyKey: po.idempotencyKey,
    attemptNo: nextAttempt,
    event,
    endpoint: `${method} ${url}`,
    httpStatus,
    status,
    latencyMs,
    hmacValid: true,
    timestampSkewSec: 0,
    time: ts,
    headersJson: JSON.stringify(
      {
        "Idempotency-Key": po.idempotencyKey,
        "X-Adapter": partner.adapterClass,
        "X-Timeout-Ms": "15000",
      },
      null,
      2,
    ),
    payload: JSON.stringify(
      {
        production_order_id: po.id,
        order_id: po.orderId.replace("#", ""),
        file_sha256: po.fileSha256.slice(0, 20),
        signed_url_ttl: po.signedUrlExpiresIn,
      },
      null,
      2,
    ),
    response: JSON.stringify(responseObj, null, 2),
  };
}
