import crypto from "node:crypto";
import cors from "cors";
import express from "express";

type FactoryMode = "NORMAL" | "TIMEOUT" | "ERROR_500" | "ERROR_422" | "ALREADY_PRINTING";

type FactoryOrderRecord = {
  partnerOrderId: string;
  productionOrderId: string;
  idempotencyKey: string;
  status: "Acknowledged" | "InProduction" | "Packed" | "Revoked";
  payload: Record<string, unknown>;
  createdAt: string;
};

const PORT = Number(process.env.MOCK_PARTNER_PORT || 4010);
const TEECRAFT_API_URL = process.env.TEECRAFT_API_URL || "http://localhost:4000";
const PARTNER_SECRET = process.env.PARTNER_WEBHOOK_SECRET || "whsec_teecraft_demo_secret_1";
const THREEPL_SECRET = process.env.THREEPL_WEBHOOK_SECRET || "whsec_teecraft_3pl_secret";

let factoryMode: FactoryMode = "NORMAL";
const ordersById = new Map<string, FactoryOrderRecord>();
const ordersByIdempotency = new Map<string, FactoryOrderRecord>();
const shipmentsByTracking = new Map<string, { orderId: string; trackingNumber: string; status: string }>();

function signPartnerPayload(rawBody: string, timestampSec: string, secret = PARTNER_SECRET): string {
  return crypto.createHmac("sha256", secret).update(`${timestampSec}.${rawBody}`).digest("hex");
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "teecraft-mock-partners", mode: factoryMode });
});

app.get("/mock/state", (_req, res) => {
  res.json({
    factoryMode,
    ordersCount: ordersById.size,
    orders: Array.from(ordersById.values()),
    shipments: Array.from(shipmentsByTracking.values()),
  });
});

app.post("/mock/mode", (req, res) => {
  const nextMode = req.body?.mode as FactoryMode | undefined;
  if (
    !nextMode ||
    !["NORMAL", "TIMEOUT", "ERROR_500", "ERROR_422", "ALREADY_PRINTING"].includes(nextMode)
  ) {
    return res.status(400).json({ error: "INVALID_MODE" });
  }
  factoryMode = nextMode;
  return res.json({ ok: true, factoryMode });
});

// Mock Print Factory: Receive Production Order
app.post("/api/orders", async (req, res) => {
  const idempotencyKey =
    (req.headers["idempotency-key"] as string) || String(req.body?.idempotency_key || "");

  if (factoryMode === "TIMEOUT") {
    await new Promise((r) => setTimeout(r, 18000));
    return res.status(504).json({ error: "gateway_timeout" });
  }
  if (factoryMode === "ERROR_500") {
    return res.status(500).json({ error: "mock_factory_internal_error" });
  }
  if (factoryMode === "ERROR_422") {
    return res.status(422).json({ error: "invalid_partner_sku_or_artwork" });
  }

  if (idempotencyKey && ordersByIdempotency.has(idempotencyKey)) {
    const existing = ordersByIdempotency.get(idempotencyKey)!;
    return res.status(200).json({
      accepted: true,
      duplicate: true,
      partner_order_id: existing.partnerOrderId,
      status: existing.status,
    });
  }

  const productionOrderId = String(req.body?.production_order_id || crypto.randomUUID());
  const partnerOrderId = `CX-${Date.now().toString().slice(-6)}`;
  const initialStatus = factoryMode === "ALREADY_PRINTING" ? "InProduction" : "Acknowledged";
  const record: FactoryOrderRecord = {
    partnerOrderId,
    productionOrderId,
    idempotencyKey: idempotencyKey || partnerOrderId,
    status: initialStatus,
    payload: req.body || {},
    createdAt: new Date().toISOString(),
  };

  ordersById.set(partnerOrderId, record);
  ordersById.set(productionOrderId, record);
  if (idempotencyKey) ordersByIdempotency.set(idempotencyKey, record);

  return res.status(202).json({
    accepted: true,
    partner_order_id: partnerOrderId,
    production_order_id: productionOrderId,
    status: record.status,
  });
});

// Mock Print Factory: Status Lookup (used after timeout or Ops reconciliation)
app.get("/api/orders/:id", (req, res) => {
  const rec = ordersById.get(req.params.id);
  if (!rec) {
    return res.status(404).json({ found: false, error: "ORDER_NOT_FOUND_AT_FACTORY" });
  }
  return res.json({
    found: true,
    partner_order_id: rec.partnerOrderId,
    production_order_id: rec.productionOrderId,
    status: rec.status,
  });
});

// Mock Print Factory: 2-Phase Revoke (200 OK vs 409 ALREADY_PRINTING)
app.post("/api/orders/:id/revoke", (req, res) => {
  const rec = ordersById.get(req.params.id);
  if (!rec) {
    return res.status(200).json({ revoked: true, note: "Not yet registered at factory" });
  }
  if (factoryMode === "ALREADY_PRINTING" || rec.status === "InProduction" || rec.status === "Packed") {
    return res.status(409).json({
      revoked: false,
      error: "ALREADY_PRINTING",
      retryable: false,
      message: "Đơn đã đưa lên chuyền in tại xưởng, không thể thu hồi.",
    });
  }
  rec.status = "Revoked";
  return res.status(200).json({
    revoked: true,
    partner_order_id: rec.partnerOrderId,
    reason: req.body?.reason || "CUSTOMER_CANCEL",
  });
});

// Helper: Push signed callback to TeeCraft POST /api/partner/callback
app.post("/mock/factory/simulate-callback", async (req, res) => {
  const {
    partner_order_id,
    production_order_id,
    status = "InProduction",
    event_id,
    timestamp_sec,
    override_secret,
  } = req.body || {};

  const rec = ordersById.get(partner_order_id || production_order_id);
  if (rec && (status === "InProduction" || status === "Packed")) {
    rec.status = status;
  }

  const bodyObj = {
    partner_order_id: partner_order_id || rec?.partnerOrderId || "CX-UNKNOWN",
    production_order_id: production_order_id || rec?.productionOrderId,
    status,
    note: `Mock Factory báo trạng thái ${status}`,
  };
  const rawBody = JSON.stringify(bodyObj);
  const ts = String(timestamp_sec ?? Math.floor(Date.now() / 1000));
  const evId = String(event_id || `ev_fac_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const sig = signPartnerPayload(rawBody, ts, override_secret || PARTNER_SECRET);

  const resp = await fetch(`${TEECRAFT_API_URL}/api/partner/callback`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Event-Id": evId,
      "X-Timestamp": ts,
      "X-Signature": sig,
    },
    body: rawBody,
  });
  const data = await resp.json().catch(() => ({}));
  return res.status(resp.status).json({ sentEventId: evId, apiStatus: resp.status, apiResponse: data });
});

// Mock 3PL: Create Shipment & Simulate Webhook Callbacks
app.post("/api/3pl/shipments", (req, res) => {
  const orderId = String(req.body?.order_id || "");
  const trackingNumber = `TC3PL-${Date.now().toString().slice(-8)}`;
  shipmentsByTracking.set(trackingNumber, { orderId, trackingNumber, status: "Created" });
  return res.status(201).json({
    tracking_number: trackingNumber,
    tracking_url: `https://mock3pl.teecraft.vn/track/${trackingNumber}`,
  });
});

app.post("/mock/3pl/simulate-callback", async (req, res) => {
  const { tracking_number, status = "Delivered", event_id, location, description } = req.body || {};
  const bodyObj = {
    tracking_number,
    status,
    location: location || "TP. Hồ Chí Minh",
    description: description || `Mock 3PL cập nhật trạng thái ${status}`,
  };
  const rawBody = JSON.stringify(bodyObj);
  const ts = String(Math.floor(Date.now() / 1000));
  const evId = String(event_id || `ev_3pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const sig = signPartnerPayload(rawBody, ts, THREEPL_SECRET);

  const resp = await fetch(`${TEECRAFT_API_URL}/api/3pl/callback`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Event-Id": evId,
      "X-Timestamp": ts,
      "X-Signature": sig,
    },
    body: rawBody,
  });
  const data = await resp.json().catch(() => ({}));
  return res.status(resp.status).json({ sentEventId: evId, apiStatus: resp.status, apiResponse: data });
});

app.listen(PORT, () => {
  console.log(`[MockPartners] Print Factory + 3PL listening on http://localhost:${PORT}`);
});
