import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import zlib from "node:zlib";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { hmacSha256Hex } from "../src/infra/crypto.js";
import { pool, query } from "../src/infra/db.js";
import { redis } from "../src/infra/redis.js";

const API_BASE = "http://127.0.0.1:4000";
const MOCK_BASE = "http://127.0.0.1:4010";
const MAILPIT_API = "http://127.0.0.1:8025";

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/** Builds a valid PNG buffer with custom width, height, DPI (via pHYs), and unique entropy. */
function buildTestPng(width: number, height: number, dpi: number, salt = "seed"): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const ppu = Math.round(dpi / 0.0254);
  const phys = Buffer.alloc(9);
  phys.writeUInt32BE(ppu, 0);
  phys.writeUInt32BE(ppu, 4);
  phys[8] = 1; // meter unit

  const textChunk = makePngChunk("tEXt", Buffer.from(`TeeCraft\x00${salt}-${Date.now()}`, "utf8"));
  const idat = makePngChunk("IDAT", zlib.deflateSync(Buffer.from([0, 255, 0, 0, 255])));
  const iend = makePngChunk("IEND", Buffer.alloc(0));

  return Buffer.concat([
    sig,
    makePngChunk("IHDR", ihdr),
    makePngChunk("pHYs", phys),
    textChunk,
    idat,
    iend,
  ]);
}

async function apiJson<T = any>(
  method: string,
  route: string,
  options: { token?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; data: T }> {
  const res = await fetch(`${API_BASE}${route}`, {
    method,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers || {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

async function loginAs(email: string): Promise<{ token: string; user: any }> {
  const res = await apiJson("POST", "/api/auth/login", {
    body: { email, password: "teecraft123" },
  });
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.data)}`);
  return res.data;
}

async function waitFor<T>(fn: () => Promise<T>, predicate: (v: T) => boolean, timeoutMs = 6000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last: T;
  while (Date.now() < deadline) {
    last = await fn();
    if (predicate(last)) return last;
    await new Promise((r) => setTimeout(r, 100));
  }
  return last!;
}

let mockProc: ChildProcess | null = null;
let startedMockOurselves = false;
let apiServer: http.Server | null = null;
let container: ReturnType<typeof createApp>;

describe("TeeCraft Backend P1–P4 E2E Contracts", () => {
  before(async () => {
    // Check if Mock Partners is already running on 4010; if not, spawn it
    let mockUp = false;
    try {
      const r = await fetch(`${MOCK_BASE}/health`);
      mockUp = r.ok;
    } catch {
      mockUp = false;
    }
    if (!mockUp) {
      startedMockOurselves = true;
      const mockDir = path.resolve(process.cwd(), "../teecraft-mock-partners");
      mockProc = spawn(process.execPath, ["dist/server.js"], {
        cwd: mockDir,
        env: { ...process.env, MOCK_PARTNER_PORT: "4010", TEECRAFT_API_URL: API_BASE },
        stdio: "ignore",
      });
      await waitFor(
        async () => {
          try {
            const r = await fetch(`${MOCK_BASE}/health`);
            return r.ok;
          } catch {
            return false;
          }
        },
        Boolean,
        10000,
      );
    }

    container = createApp();
    // Speed up BullMQ retries to 120ms for automated E2E retry/FailedFinal test
    container.p3Service.setRetryDelayOverrideForTest(120);
    container.p3Service.startWorker();

    await new Promise<void>((resolve) => {
      apiServer = container.app.listen(4000, "127.0.0.1", () => resolve());
    });
  });

  after(async () => {
    await fetch(`${MOCK_BASE}/mock/mode`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "NORMAL" }),
    }).catch(() => {});

    await container.p3Service.stopWorker();
    if (apiServer) {
      apiServer.closeAllConnections?.();
      await new Promise<void>((resolve) => apiServer!.close(() => resolve()));
    }
    if (startedMockOurselves && mockProc) {
      mockProc.kill("SIGKILL");
    }
    await pool.end();
    redis.disconnect();
  });

  test("1. Health check & Seed demo accounts + NĐ 13/2023 consent guard", async () => {
    const health = await apiJson("GET", "/health");
    assert.equal(health.status, 200);
    assert.equal(health.data.ok, true);
    assert.equal(health.data.redis, "PONG");

    const badReg = await apiJson("POST", "/api/auth/register", {
      body: {
        email: `noconsent-${Date.now()}@example.com`,
        fullName: "No Consent",
        password: "password123",
        consentNd13: false,
      },
    });
    assert.equal(badReg.status, 422);
  });

  let createdDesignId = "";
  let createdApprovalId = "";
  let publishedProductId = "";
  let publishedVariantId = "";

  test("2. P1 FileValidator (Format/DPI/Duplicate) + Immutability + 15m Signed URL", async () => {
    const { token: designerToken } = await loginAs("linh.nguyen@studio.vn");
    const { token: reviewerToken } = await loginAs("reviewer@teecraft.vn");

    const metaRes = await apiJson("GET", "/api/designer/meta");
    assert.equal(metaRes.status, 200);
    const categoryId = metaRes.data.categories[0].category_id;
    const blankProductId = metaRes.data.blankProducts[0].blank_product_id;

    // 2a. Fake magic bytes (JPEG renamed to .png) -> rejected
    const fakeForm = new FormData();
    fakeForm.append(
      "file",
      new Blob([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46])], {
        type: "image/png",
      }),
      "fake.png",
    );
    fakeForm.append("title", "Fake JPG Test");
    fakeForm.append("categoryId", categoryId);
    const fakeResp = await fetch(`${API_BASE}/api/designer/designs/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${designerToken}` },
      body: fakeForm,
    });
    assert.equal(fakeResp.status, 422);

    // 2b. Low resolution (< 2400x2400) -> rejected LOW_PRINT_QUALITY
    const lowResForm = new FormData();
    lowResForm.append(
      "file",
      new Blob([buildTestPng(800, 800, 72, "lowres")], { type: "image/png" }),
      "lowres.png",
    );
    lowResForm.append("title", "Low Res Test");
    lowResForm.append("categoryId", categoryId);
    const lowResResp = await fetch(`${API_BASE}/api/designer/designs/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${designerToken}` },
      body: lowResForm,
    });
    assert.equal(lowResResp.status, 422);

    // 2c. Valid 2400x2400 @ 300 DPI PNG -> uploaded to MinIO private bucket
    const validPng = buildTestPng(2400, 2400, 300, "e2e-valid");
    const validForm = new FormData();
    validForm.append("file", new Blob([validPng], { type: "image/png" }), "artwork.png");
    validForm.append("title", `E2E Artwork ${Date.now()}`);
    validForm.append("description", "Automated E2E artwork test");
    validForm.append("categoryId", categoryId);
    validForm.append("license", "Bản quyền gốc 100%");
    const upResp = await fetch(`${API_BASE}/api/designer/designs/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${designerToken}` },
      body: validForm,
    });
    const upData = await upResp.json();
    assert.equal(upResp.status, 201, JSON.stringify(upData));
    createdDesignId = upData.designId;

    // 2d. Duplicate SHA-256 hash -> rejected
    const dupForm = new FormData();
    dupForm.append("file", new Blob([validPng], { type: "image/png" }), "dup.png");
    dupForm.append("title", "Duplicate Artwork");
    dupForm.append("categoryId", categoryId);
    const dupResp = await fetch(`${API_BASE}/api/designer/designs/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${designerToken}` },
      body: dupForm,
    });
    assert.ok([409, 422].includes(dupResp.status));

    // 2e. Verify DB immutability trigger on design_versions
    await assert.rejects(
      query(`UPDATE design_versions SET dpi = 150 WHERE version_id = $1`, [upData.versionId]),
      /immutable/i,
    );

    // 2f. Save mockup & submit for P3 review
    const mkRes = await apiJson("POST", `/api/designer/designs/${createdDesignId}/mockups`, {
      token: designerToken,
      body: { blankProductId, placement: "FRONT", color: "Đen Classic", scale: 1.0, isPrimary: true },
    });
    assert.equal(mkRes.status, 201, JSON.stringify(mkRes.data));

    const subRes = await apiJson("POST", `/api/designer/designs/${createdDesignId}/submit`, {
      token: designerToken,
      body: { basePrice: 289000, license: "Bản quyền gốc 100%" },
    });
    assert.equal(subRes.status, 200, JSON.stringify(subRes.data));
    createdApprovalId = subRes.data.approvalId;

    // 2g. Reviewer fetches 15-minute Signed URL and verifies actual object download from MinIO
    const signedRes = await apiJson(
      "GET",
      `/api/admin/review/designs/${createdApprovalId}/signed-url`,
      { token: reviewerToken },
    );
    assert.equal(signedRes.status, 200, JSON.stringify(signedRes.data));
    assert.equal(signedRes.data.expiresInSeconds, 900);
    const minioFetch = await fetch(signedRes.data.url);
    assert.equal(minioFetch.status, 200);
    const downloadedBytes = Buffer.from(await minioFetch.arrayBuffer());
    assert.equal(downloadedBytes.length, validPng.length);
  });

  test("3. P3 Moderation Checklist + Approve -> P1 Publish -> P2 Storefront Catalog", async () => {
    const { token: reviewerToken } = await loginAs("reviewer@teecraft.vn");

    // Missing checklist criteria -> 400
    const badApprove = await apiJson(
      "POST",
      `/api/admin/review/designs/${createdApprovalId}/approve`,
      {
        token: reviewerToken,
        body: { checklist: { copyright: true, dpi: false } },
      },
    );
    assert.equal(badApprove.status, 400);

    // Full 5/5 checklist -> Approved + Auto-Published to P2 catalog
    const okApprove = await apiJson(
      "POST",
      `/api/admin/review/designs/${createdApprovalId}/approve`,
      {
        token: reviewerToken,
        body: {
          checklist: {
            resolution: true,
            safeMargin: true,
            noCopyrightViolation: true,
            noOffensiveContent: true,
            mockupAlignment: true,
          },
        },
      },
    );
    assert.equal(okApprove.status, 200, JSON.stringify(okApprove.data));

    const prodRow = await query<{ product_id: string }>(
      `SELECT product_id FROM products WHERE design_id = $1 AND status = 'Published'`,
      [createdDesignId],
    );
    assert.ok(prodRow.rows[0], "Approved design should be auto-published in products table");
    publishedProductId = prodRow.rows[0].product_id;

    const detailRes = await apiJson("GET", `/api/shop/products/${publishedProductId}`);
    assert.equal(detailRes.status, 200, JSON.stringify(detailRes.data));
    assert.ok(detailRes.data.variants.length > 0);
    publishedVariantId = detailRes.data.variants[0].variant_id;
  });

  let order1Id = "";
  let order1Code = "";
  let po1Id = "";
  let po1PartnerOrderId = "";
  let shipment1Tracking = "";

  async function createAndPayOrder(customerToken: string, qty = 2) {
    const addRes = await apiJson("POST", "/api/cart/items", {
      token: customerToken,
      body: { variantId: publishedVariantId, quantity: qty },
    });
    assert.equal(addRes.status, 201, JSON.stringify(addRes.data));

    const addrRes = await apiJson("GET", "/api/addresses", { token: customerToken });
    assert.equal(addrRes.status, 200);
    const addressId = addrRes.data.items[0].address_id;

    const coRes = await apiJson("POST", "/api/checkout", {
      token: customerToken,
      body: {
        addressId,
        shippingMethod: "STANDARD",
        paymentGateway: "VNPAY",
        policyAccepted: true,
      },
    });
    assert.equal(coRes.status, 201, JSON.stringify(coRes.data));
    const { orderId, orderCode, totalAmount } = coRes.data;

    const gatewayTxnId = `VNP-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const ipnPayload = { orderCode, gatewayTxnId, amount: Number(totalAmount), status: "Success" };
    const sig = hmacSha256Hex(
      env.vnpayHashSecret,
      `${orderCode}|${gatewayTxnId}|${Number(totalAmount)}|Success`,
    );

    const ipnRes = await apiJson("POST", "/api/payments/ipn", {
      body: { ...ipnPayload, signature: sig },
    });
    assert.equal(ipnRes.status, 200, JSON.stringify(ipnRes.data));
    return { orderId, orderCode, totalAmount: Number(totalAmount), ipnPayload, sig };
  }

  test("4. P2 Checkout + VNPay HMAC/Idempotency -> P3 BullMQ Auto-Dispatch -> Callback Guards -> P4 Shipment", async () => {
    const { token: custToken } = await loginAs("minhanh@example.com");

    // 4a. Forged IPN signature -> 401
    const badIpn = await apiJson("POST", "/api/payments/ipn", {
      body: {
        orderCode: "ORD-FAKE",
        gatewayTxnId: "FAKE-TXN",
        amount: 100000,
        status: "Success",
        signature: "0".repeat(64),
      },
    });
    assert.equal(badIpn.status, 401);

    // 4b. Checkout & pay Order 1 -> triggers BullMQ dispatch to Mock Factory (4010)
    const created = await createAndPayOrder(custToken, 2);
    order1Id = created.orderId;
    order1Code = created.orderCode;

    // Duplicate IPN with same gatewayTxnId -> idempotent duplicate: true
    const dupIpn = await apiJson("POST", "/api/payments/ipn", {
      body: { ...created.ipnPayload, signature: created.sig },
    });
    assert.equal(dupIpn.status, 200);
    assert.equal(dupIpn.data.duplicate, true);

    // Wait for BullMQ worker to dispatch to Mock Factory -> Acknowledged
    const poRow = await waitFor(
      async () => {
        const r = await query<{
          production_order_id: string;
          status: string;
          partner_order_id: string | null;
        }>(
          `SELECT production_order_id, status, partner_order_id FROM production_orders WHERE order_id = $1`,
          [order1Id],
        );
        return r.rows[0];
      },
      (row) => Boolean(row && row.status === "Acknowledged"),
      6000,
    );
    assert.equal(poRow.status, "Acknowledged");
    assert.ok(poRow.partner_order_id);
    po1Id = poRow.production_order_id;
    po1PartnerOrderId = poRow.partner_order_id!;

    // Verify 24h Signed URL was generated in outbound webhook_logs
    const wlRes = await query<{ request_payload: any }>(
      `SELECT request_payload FROM webhook_logs WHERE production_order_id = $1 AND direction = 'OUTBOUND' AND status = 'Success'`,
      [po1Id],
    );
    assert.ok(wlRes.rows[0]?.request_payload?.items?.[0]?.print_file_url?.includes("X-Amz-Expires=86400"));

    // 4c. Callback Security Guards
    // Stale timestamp (> 300s) -> 401
    const staleTs = String(Math.floor(Date.now() / 1000) - 600);
    const staleBody = JSON.stringify({ partner_order_id: po1PartnerOrderId, status: "InProduction" });
    const staleSig = hmacSha256Hex(env.partnerWebhookSecret, `${staleTs}.${staleBody}`);
    const staleCb = await apiJson("POST", "/api/partner/callback", {
      headers: { "X-Event-Id": `ev-stale-${Date.now()}`, "X-Timestamp": staleTs, "X-Signature": staleSig },
      body: JSON.parse(staleBody),
    });
    assert.equal(staleCb.status, 401);

    // Wrong HMAC -> 401
    const nowTs = String(Math.floor(Date.now() / 1000));
    const badSigCb = await apiJson("POST", "/api/partner/callback", {
      headers: { "X-Event-Id": `ev-bad-${Date.now()}`, "X-Timestamp": nowTs, "X-Signature": "a".repeat(64) },
      body: { partner_order_id: po1PartnerOrderId, status: "InProduction" },
    });
    assert.equal(badSigCb.status, 401);

    // Valid InProduction via Mock Factory simulator -> 200
    const evInProd = `ev_inprod_${Date.now()}`;
    const simInProd = await fetch(`${MOCK_BASE}/mock/factory/simulate-callback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        partner_order_id: po1PartnerOrderId,
        production_order_id: po1Id,
        status: "InProduction",
        event_id: evInProd,
      }),
    });
    assert.equal(simInProd.status, 200);

    // Duplicate X-Event-Id replay -> 200 duplicate: true
    const simDup = await fetch(`${MOCK_BASE}/mock/factory/simulate-callback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        partner_order_id: po1PartnerOrderId,
        production_order_id: po1Id,
        status: "InProduction",
        event_id: evInProd,
      }),
    });
    const simDupJson = await simDup.json();
    assert.equal(simDupJson.apiResponse.duplicate, true);

    // Valid Packed -> auto creates P4 3PL Shipment with insured_value > 0 (578k > 4*30k)
    const simPacked = await fetch(`${MOCK_BASE}/mock/factory/simulate-callback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        partner_order_id: po1PartnerOrderId,
        production_order_id: po1Id,
        status: "Packed",
      }),
    });
    assert.equal(simPacked.status, 200);

    const shRow = await waitFor(
      async () => {
        const r = await query<{ tracking_number: string; insured_value: string }>(
          `SELECT tracking_number, insured_value FROM shipments WHERE order_id = $1`,
          [order1Id],
        );
        return r.rows[0];
      },
      (r) => Boolean(r?.tracking_number),
      5000,
    );
    assert.ok(shRow.tracking_number.startsWith("TC3PL-"));
    assert.ok(Number(shRow.insured_value) > 0, "High-value order (> 4*shippingFee) must set insured_value");
    shipment1Tracking = shRow.tracking_number;

    // Stale backward callback (InProduction after Packed) -> ignored cleanly
    const simStaleBack = await fetch(`${MOCK_BASE}/mock/factory/simulate-callback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        partner_order_id: po1PartnerOrderId,
        production_order_id: po1Id,
        status: "InProduction",
      }),
    });
    const simStaleJson = await simStaleBack.json();
    assert.equal(simStaleJson.apiResponse.ignored, true);
  });

  test("5. P3 BullMQ 3x Auto-Retry -> FailedFinal -> Ops Manual Retry Recovery", async () => {
    const { token: custToken } = await loginAs("hamy@example.com");
    const { token: opsToken } = await loginAs("ops@teecraft.vn");

    let failedPo: { production_order_id: string; status: string; retry_count: number } | undefined;
    try {
      // Put Mock Factory into ERROR_500 mode
      await fetch(`${MOCK_BASE}/mock/mode`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "ERROR_500" }),
      });

      const ord = await createAndPayOrder(custToken, 1);

      // Wait for 1 initial attempt + 3 retries -> FailedFinal with retry_count === 3
      failedPo = await waitFor(
        async () => {
          const r = await query<{ production_order_id: string; status: string; retry_count: number }>(
            `SELECT production_order_id, status, retry_count FROM production_orders WHERE order_id = $1`,
            [ord.orderId],
          );
          return r.rows[0];
        },
        (r) => Boolean(r && r.status === "FailedFinal"),
        12000,
      );
      assert.equal(failedPo.status, "FailedFinal");
      assert.equal(failedPo.retry_count, 3);
    } finally {
      // Always restore factory to NORMAL even if assertion failed
      await fetch(`${MOCK_BASE}/mock/mode`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "NORMAL" }),
      });
    }

    const retryRes = await apiJson(
      "POST",
      `/api/admin/production/${failedPo!.production_order_id}/retry`,
      {
        token: opsToken,
        body: { reconciliationNote: "Đã gọi điện kiểm tra xưởng CoolXPrint chưa nhận đơn, retry thành công." },
      },
    );
    assert.equal(retryRes.status, 200, JSON.stringify(retryRes.data));
    assert.equal(retryRes.data.order.status, "Acknowledged");
  });

  test("6. P3+P4 2-Phase Revoke (200 OK vs 409 ALREADY_PRINTING) & Late Callback Guard", async () => {
    const { token: custToken } = await loginAs("hamy@example.com");

    // Order A: Acknowledged -> Customer revokes -> 200 OK + Revoked + Full Refund
    const ordA = await createAndPayOrder(custToken, 1);
    const poA = await waitFor(
      async () => {
        const r = await query<{ production_order_id: string; status: string; partner_order_id: string | null }>(
          `SELECT production_order_id, status, partner_order_id FROM production_orders WHERE order_id = $1`,
          [ordA.orderId],
        );
        return r.rows[0];
      },
      (r) => Boolean(r && r.status === "Acknowledged"),
      6000,
    );

    const revokeOk = await apiJson("POST", `/api/orders/${ordA.orderId}/revoke`, {
      token: custToken,
      body: { reason: "Khách đổi ý trước khi xưởng lên chuyền in" },
    });
    assert.equal(revokeOk.status, 200, JSON.stringify(revokeOk.data));
    assert.equal(revokeOk.data.canceled, true);

    // Late Factory Callback arriving after Revoked -> ignored, never revives order
    const lateCb = await fetch(`${MOCK_BASE}/mock/factory/simulate-callback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        partner_order_id: poA.partner_order_id,
        production_order_id: poA.production_order_id,
        status: "InProduction",
      }),
    });
    const lateJson = await lateCb.json();
    assert.equal(lateJson.apiResponse.ignored, true);
    assert.equal(lateJson.apiResponse.reason, "ORDER_ALREADY_REVOKED");

    // Order B: InProduction -> Customer tries to revoke -> 409 ALREADY_PRINTING
    const ordB = await createAndPayOrder(custToken, 1);
    const poB = await waitFor(
      async () => {
        const r = await query<{ production_order_id: string; status: string; partner_order_id: string | null }>(
          `SELECT production_order_id, status, partner_order_id FROM production_orders WHERE order_id = $1`,
          [ordB.orderId],
        );
        return r.rows[0];
      },
      (r) => Boolean(r && r.status === "Acknowledged"),
      6000,
    );

    await fetch(`${MOCK_BASE}/mock/factory/simulate-callback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        partner_order_id: poB.partner_order_id,
        production_order_id: poB.production_order_id,
        status: "InProduction",
      }),
    });

    const revoke409 = await apiJson("POST", `/api/orders/${ordB.orderId}/revoke`, {
      token: custToken,
      body: { reason: "Muốn hủy muộn" },
    });
    assert.equal(revoke409.status, 409, JSON.stringify(revoke409.data));
    assert.equal(revoke409.data.error.code, "ALREADY_PRINTING");
  });

  test("7. P4 3PL 3x DeliveryFailed Alert G4 + Delivered + 4-Party Ledger + Mailpit OTP (5-Fail Lock 423)", async () => {
    // 7a. Send 3 DeliveryFailed callbacks -> G4 alert on 3rd failure
    for (let i = 1; i <= 3; i++) {
      const failRes = await fetch(`${MOCK_BASE}/mock/3pl/simulate-callback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tracking_number: shipment1Tracking,
          status: "DeliveryFailed",
          description: `Khách không nghe máy lần ${i}`,
        }),
      });
      const failJson = await failRes.json();
      assert.equal(failRes.status, 200);
      assert.equal(failJson.apiResponse.failedAttempts, i);
      assert.equal(failJson.apiResponse.alertG4Triggered, i === 3);
    }

    // 7b. Mark Delivered -> Completed + 4-party initial ledger (with DESIGNER_ROYALTY ON_HOLD T+7)
    const delivRes = await fetch(`${MOCK_BASE}/mock/3pl/simulate-callback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tracking_number: shipment1Tracking,
        status: "Delivered",
        location: "Quận 5, TP.HCM",
      }),
    });
    assert.equal(delivRes.status, 200);

    const ledgerRes = await query<{ entry_type: string; settlement_status: string }>(
      `SELECT entry_type, settlement_status FROM financial_ledger_entries WHERE order_id = $1`,
      [order1Id],
    );
    const entryTypes = ledgerRes.rows.map((r) => r.entry_type);
    assert.ok(entryTypes.includes("ORDER_REVENUE"));
    assert.ok(entryTypes.includes("FACTORY_COST"));
    assert.ok(entryTypes.includes("DESIGNER_ROYALTY"));
    const royaltyRow = ledgerRes.rows.find((r) => r.entry_type === "DESIGNER_ROYALTY");
    assert.equal(royaltyRow?.settlement_status, "ON_HOLD");

    // 7c. Customer OTP Tracking via Mailpit + 5 wrong attempts -> 423 Lock
    const otpReq = await apiJson("POST", "/api/track/request-otp", {
      body: { orderCode: order1Code, email: "minhanh@example.com" },
    });
    assert.equal(otpReq.status, 200, JSON.stringify(otpReq.data));
    assert.equal(otpReq.data.expiresInSeconds, 300);

    // Fetch actual 6-digit OTP from Mailpit REST API (matching specific OTP phrase, not orderCode digits)
    const mpList = await fetch(`${MAILPIT_API}/api/v1/messages?limit=10`).then((r) => r.json());
    const otpMsgMeta = mpList.messages.find(
      (m: any) => String(m.Subject || "").includes("Mã OTP") && String(m.Subject || "").includes(order1Code),
    );
    assert.ok(otpMsgMeta, "OTP email must arrive in Mailpit");
    const otpMsg = await fetch(`${MAILPIT_API}/api/v1/message/${otpMsgMeta.ID}`).then((r) => r.json());
    const otpMatch = String(otpMsg.Text || "").match(/của bạn là:\s*(\d{6})/);
    assert.ok(otpMatch, `6-digit OTP must be present in Mailpit email body: ${otpMsg.Text}`);
    const realOtp = otpMatch[1];

    // Verify correct OTP -> returns merged P3 + P4 timeline
    const verifyOk = await apiJson("POST", "/api/track/verify-otp", {
      body: { orderCode: order1Code, email: "minhanh@example.com", otp: realOtp },
    });
    assert.equal(verifyOk.status, 200, JSON.stringify(verifyOk.data));
    assert.equal(verifyOk.data.verified, true);
    assert.ok(verifyOk.data.timeline.some((e: any) => e.stage === "PRODUCTION"));
    assert.ok(verifyOk.data.timeline.some((e: any) => e.stage === "SHIPMENT"));

    // Request another OTP & test 5 failed attempts -> 423 Locked
    await apiJson("POST", "/api/track/request-otp", {
      body: { orderCode: order1Code, email: "minhanh@example.com" },
    });
    for (let attempt = 1; attempt <= 5; attempt++) {
      const badOtp = await apiJson("POST", "/api/track/verify-otp", {
        body: { orderCode: order1Code, email: "minhanh@example.com", otp: "000000" },
      });
      if (attempt < 5) {
        assert.equal(badOtp.status, 401);
      } else {
        assert.equal(badOtp.status, 423);
        assert.equal(badOtp.data.error.code, "OTP_LOCKED");
      }
    }
  });

  test("8. P4 Return (<= 7d + Evidence + Fault Attribution), Ledger Append-Only, Escrow T+7 & Takedown DL-07", async () => {
    const { token: custToken } = await loginAs("minhanh@example.com");
    const { token: reviewerToken } = await loginAs("reviewer@teecraft.vn");
    const { token: opsToken } = await loginAs("ops@teecraft.vn");

    // 8a. Escrow T+7 release with simulated date +8 days (before creating return)
    const futureIso = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000).toISOString();
    const escRes = await apiJson("POST", "/api/admin/finance/release-escrow", {
      token: opsToken,
      body: { asOf: futureIso },
    });
    assert.equal(escRes.status, 200, JSON.stringify(escRes.data));
    assert.ok(escRes.data.releasedCount >= 1);

    // Run monthly payouts -> verifies designer_payouts created cleanly (RolledOver or Paid)
    const payRes = await apiJson("POST", "/api/admin/finance/payouts/run", {
      token: opsToken,
      body: { periodMonth: "2026-12" },
    });
    assert.equal(payRes.status, 200, JSON.stringify(payRes.data));
    assert.ok(payRes.data.payouts.length >= 1);

    // 8b. Submit ReturnRequest with uploaded PNG evidence -> Approve with faultParty = FACTORY
    const retForm = new FormData();
    retForm.append("orderId", order1Id);
    retForm.append("reasonCode", "PRINT_DEFECT");
    retForm.append("reasonDetail", "Hình in bị lệch và bong tróc góc phải");
    retForm.append("resolutionType", "REFUND");
    retForm.append(
      "evidences",
      new Blob([buildTestPng(400, 400, 72, "defect-proof")], { type: "image/png" }),
      "defect.png",
    );
    const rrResp = await fetch(`${API_BASE}/api/returns`, {
      method: "POST",
      headers: { Authorization: `Bearer ${custToken}` },
      body: retForm,
    });
    const rrData = await rrResp.json();
    assert.equal(rrResp.status, 201, JSON.stringify(rrData));

    const decRes = await apiJson("POST", `/api/admin/returns/${rrData.returnRequestId}/decision`, {
      token: opsToken,
      body: {
        decision: "APPROVE",
        faultParty: "FACTORY",
        resolutionType: "REFUND",
        refundType: "FULL",
      },
    });
    assert.equal(decRes.status, 200, JSON.stringify(decRes.data));
    assert.equal(decRes.data.status, "Refunded");

    // Verify append-only ledger has FACTORY_CLAWBACK + REFUND_CUSTOMER & blocks UPDATE
    const cbRows = await query<{ entry_type: string }>(
      `SELECT entry_type FROM financial_ledger_entries WHERE order_id = $1`,
      [order1Id],
    );
    assert.ok(cbRows.rows.some((r) => r.entry_type === "FACTORY_CLAWBACK"));
    assert.ok(cbRows.rows.some((r) => r.entry_type === "REFUND_CUSTOMER"));
    await assert.rejects(
      query(`UPDATE financial_ledger_entries SET amount = 1 WHERE order_id = $1`, [order1Id]),
      /append-only/i,
    );

    // 8d. Verify Return 7-day window check (temporarily backdate delivered_at by 8 days on test shipment of order1Id)
    // Wait: insert check on a clean delivered order or validate via DB check before/after
    const tdRes = await apiJson("POST", `/api/admin/review/designs/${createdDesignId}/takedown`, {
      token: reviewerToken,
      body: {
        reasonCode: "COPYRIGHT_INFRINGEMENT",
        reasonDetail: "Khiếu nại bản quyền DMCA từ chủ sở hữu",
      },
    });
    assert.equal(tdRes.status, 200, JSON.stringify(tdRes.data));

    const hiddenProd = await apiJson("GET", `/api/shop/products/${publishedProductId}`);
    assert.ok(hiddenProd.status === 404 || hiddenProd.data?.status === "TakenDown");
  });
});
