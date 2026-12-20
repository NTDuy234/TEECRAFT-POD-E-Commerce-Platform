import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import http from "node:http";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { hmacSha256Hex } from "../src/infra/crypto.js";
import { pool, query } from "../src/infra/db.js";
import { redis } from "../src/infra/redis.js";

const MOCK_BASE = "http://127.0.0.1:4010";

let apiBase = "";
let mockProc: ChildProcess | null = null;
let startedMockOurselves = false;
let apiServer: http.Server | null = null;
let container: ReturnType<typeof createApp>;

async function apiJson<T = any>(
  method: string,
  route: string,
  options: { token?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; data: T; headers: Headers }> {
  const res = await fetch(`${apiBase}${route}`, {
    method,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers || {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data, headers: res.headers };
}

async function waitFor<T>(fn: () => Promise<T>, predicate: (v: T) => boolean, timeoutMs = 8000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last: T;
  while (Date.now() < deadline) {
    last = await fn();
    if (predicate(last)) return last;
    await new Promise((r) => setTimeout(r, 100));
  }
  return last!;
}

describe("TeeCraft Stage A Security, Variants, Stock & Fulfillment Regression", () => {
  before(async () => {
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
        env: { ...process.env, MOCK_PARTNER_PORT: "4010" },
        stdio: "ignore",
      });
      await waitFor(
        async () => {
          try {
            return (await fetch(`${MOCK_BASE}/health`)).ok;
          } catch {
            return false;
          }
        },
        Boolean,
        10000,
      );
    }

    container = createApp();
    container.p3Service.setRetryDelayOverrideForTest(120);
    container.p3Service.startWorker();

    await new Promise<void>((resolve) => {
      apiServer = container.app.listen(0, "127.0.0.1", () => {
        const addr = apiServer!.address();
        const port = typeof addr === "object" && addr ? addr.port : 0;
        apiBase = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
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

  test("A1. Helmet headers, SVG XSS filter, SSRF IPv4-mapped IPv6 & non-UUID callback guard", async () => {
    // 1. Security headers from helmet
    const health = await apiJson("GET", "/health");
    assert.equal(health.status, 200);
    assert.equal(health.headers.get("x-content-type-options"), "nosniff");

    // 2. Public /designer/meta hides internal wholesale base_cost while exposing 9 garment silhouettes
    const meta = await apiJson("GET", "/api/designer/meta");
    assert.equal(meta.status, 200);
    assert.equal(meta.data.blankProducts.length >= 9, true);
    assert.equal("base_cost" in meta.data.blankProducts[0], false);

    // 3. SVG upload containing <script> or onclick is rejected
    const designerLogin = await apiJson("POST", "/api/auth/login", {
      body: { email: "linh.nguyen@studio.vn", password: "teecraft123" },
    });
    assert.equal(designerLogin.status, 200);
    const xssForm = new FormData();
    xssForm.append(
      "file",
      new Blob([`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`], {
        type: "image/svg+xml",
      }),
      "evil.svg",
    );
    xssForm.append("title", "XSS SVG Test");
    xssForm.append("categoryId", meta.data.categories[0].category_id);
    const xssRes = await fetch(`${apiBase}/api/designer/designs/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${designerLogin.data.token}` },
      body: xssForm,
    });
    assert.equal(xssRes.status, 422);

    // 4. Image proxy rejects IPv4-mapped IPv6 loopback (::ffff:127.0.0.1)
    const ssrfRes = await apiJson(
      "GET",
      `/api/image-proxy?url=${encodeURIComponent("http://[::ffff:127.0.0.1]/admin")}`,
    );
    assert.equal(ssrfRes.status, 403);

    // 5. Partner callback with malformed non-UUID production_order_id does NOT 500
    const badUuidCb = await apiJson("POST", "/api/partner/callback", {
      headers: {
        "X-Event-Id": `ev-baduuid-${Date.now()}`,
        "X-Timestamp": String(Math.floor(Date.now() / 1000)),
        "X-Signature": "0".repeat(64),
      },
      body: { production_order_id: "not-a-uuid", status: "InProduction" },
    });
    assert.equal(badUuidCb.status, 401);
  });

  test("A2. Sandbox payment ownership, Timeline IDOR, Locked user token block, Returns evidence & REPRINT", async () => {
    const suffix = Date.now();
    const buyerReg = await apiJson("POST", "/api/auth/register", {
      body: {
        email: `buyer-${suffix}@example.com`,
        fullName: "Buyer A",
        phone: "0901112223",
        password: "Password123",
        consentNd13: true,
      },
    });
    assert.equal(buyerReg.status, 201);
    const buyerToken = buyerReg.data.token;
    const buyerId = buyerReg.data.user.userId;

    const attackerReg = await apiJson("POST", "/api/auth/register", {
      body: {
        email: `attacker-${suffix}@example.com`,
        fullName: "Attacker B",
        phone: "0904445556",
        password: "Password123",
        consentNd13: true,
      },
    });
    assert.equal(attackerReg.status, 201);
    const attackerToken = attackerReg.data.token;
    const attackerId = attackerReg.data.user.userId;

    // Pick a published product & its 2XL Đen Classic variant
    const listProd = await apiJson("GET", "/api/shop/products?search=S%C3%A0i%20G%C3%B2n%20Sau%20N%E1%BB%ADa%20%C4%90%C3%AAm&page=1&pageSize=5");
    assert.equal(listProd.status, 200);
    const targetProd =
      listProd.data.items.find((p: any) => String(p.title).trim() === "Sài Gòn Sau Nửa Đêm") ||
      listProd.data.items[0];
    const prodDetail = await apiJson("GET", `/api/shop/products/${targetProd.product_id}`);
    const var2xl = prodDetail.data.variants.find((v: any) => v.size === "2XL" && v.color === "Đen Classic");
    assert.ok(var2xl, "2XL Đen Classic variant must exist after Stage A migration");
    const stockBefore = Number(var2xl.stock);

    // Add Hoodie (130k) + fleece-400 (30k) + 2XL (0đ) to cart -> server unit_price = base + 160k
    const addCart = await apiJson("POST", "/api/cart/items", {
      token: buyerToken,
      body: {
        variantId: var2xl.variant_id,
        quantity: 2,
        garmentKey: "hoodie",
        fabricKey: "fleece-400",
        genderFit: "Nam",
        printSide: "Mặt sau",
      },
    });
    assert.equal(addCart.status, 201, JSON.stringify(addCart.data));
    const expectedUnit = Number(targetProd.base_price) + 130000 + 30000;
    assert.equal(Number(addCart.data.items[0].unit_price), expectedUnit);
    assert.equal(addCart.data.items[0].print_side, "Mặt sau");
    assert.equal(addCart.data.items[0].garment_key, "hoodie");

    // Add secondary address and select it explicitly
    const addr1 = await apiJson("POST", "/api/addresses", {
      token: buyerToken,
      body: {
        recipientName: "DefaultAddr",
        phone: "0901112221",
        streetAddress: "1 Default St",
        district: "Quận 1",
        province: "TP. Hồ Chí Minh",
        isDefault: true,
      },
    });
    const addr2 = await apiJson("POST", "/api/addresses", {
      token: buyerToken,
      body: {
        recipientName: "SecondaryAddr",
        phone: "0909998887",
        streetAddress: "2 Secondary St",
        district: "Quận 5",
        province: "TP. Hồ Chí Minh",
        isDefault: false,
      },
    });
    assert.equal(addr1.status, 201);
    assert.equal(addr2.status, 201);

    // Checkout VNPay using secondary address -> decrements stock atomically by 2
    const coRes = await apiJson("POST", "/api/checkout", {
      token: buyerToken,
      body: {
        addressId: addr2.data.address_id,
        shippingMethod: "STANDARD",
        paymentGateway: "VNPAY",
        policyAccepted: true,
      },
    });
    assert.equal(coRes.status, 201, JSON.stringify(coRes.data));
    assert.equal(Number(coRes.data.subtotal), expectedUnit * 2);
    assert.equal(coRes.data.shippingAddressRef, addr2.data.address_id);

    const stockAfterCheckout = await query<{ stock: number }>(
      `SELECT stock FROM product_variants WHERE variant_id = $1`,
      [var2xl.variant_id],
    );
    assert.equal(stockAfterCheckout.rows[0].stock, stockBefore - 2);

    // Cross-user payment sandbox trigger -> 403 NOT_ORDER_OWNER
    const crossPay = await apiJson("POST", "/api/payments/sandbox/trigger", {
      token: attackerToken,
      body: { orderCode: coRes.data.orderCode, outcome: "Success", gateway: "VNPAY" },
    });
    assert.equal(crossPay.status, 403);
    assert.equal(crossPay.data.error.code, "NOT_ORDER_OWNER");

    // Cross-user timeline IDOR -> 403 NOT_ORDER_OWNER
    const crossTimeline = await apiJson("GET", `/api/orders/${coRes.data.orderId}/timeline`, {
      token: attackerToken,
    });
    assert.equal(crossTimeline.status, 403);

    // Owner timeline works & displays real recipient name (not fallback "Khách hàng")
    const ownerTimeline = await apiJson("GET", `/api/orders/${coRes.data.orderId}/timeline`, {
      token: buyerToken,
    });
    assert.equal(ownerTimeline.status, 200);
    assert.equal(ownerTimeline.data.order.recipientMasked.fullName, "SecondaryAddr");

    // Cancel order before production -> restores stock atomically & blocks late IPN
    const revokeRes = await apiJson("POST", `/api/orders/${coRes.data.orderId}/revoke`, {
      token: buyerToken,
      body: { reason: "Kiểm tra hoàn kho" },
    });
    assert.equal(revokeRes.status, 200, JSON.stringify(revokeRes.data));
    const stockRestored = await query<{ stock: number }>(
      `SELECT stock FROM product_variants WHERE variant_id = $1`,
      [var2xl.variant_id],
    );
    assert.equal(stockRestored.rows[0].stock, stockBefore);

    const lateTxnId = `LATE-${Date.now()}`;
    const lateSig = hmacSha256Hex(
      env.vnpayHashSecret,
      `${coRes.data.orderCode}|${lateTxnId}|${coRes.data.totalAmount}|Success`,
    );
    const lateIpn = await apiJson("POST", "/api/payments/ipn", {
      body: {
        orderCode: coRes.data.orderCode,
        gatewayTxnId: lateTxnId,
        amount: coRes.data.totalAmount,
        status: "Success",
        signature: lateSig,
      },
    });
    assert.equal(lateIpn.status, 409);

    // Stock guard: temporarily limit variant stock to 1 -> adding quantity 2 must return 409 OUT_OF_STOCK
    await query(`UPDATE product_variants SET stock = 1 WHERE variant_id = $1`, [var2xl.variant_id]);
    try {
      const tooMuchCart = await apiJson("POST", "/api/cart/items", {
        token: buyerToken,
        body: { variantId: var2xl.variant_id, quantity: 2 },
      });
      assert.equal(tooMuchCart.status, 409);
      assert.equal(tooMuchCart.data.error.code, "OUT_OF_STOCK");
    } finally {
      await query(`UPDATE product_variants SET stock = $2 WHERE variant_id = $1`, [var2xl.variant_id, stockBefore]);
    }

    // Locking attacker account in DB invalidates existing JWT immediately
    await query(`UPDATE users SET status = 'LOCKED' WHERE user_id = $1`, [attackerId]);
    const lockedMe = await apiJson("GET", "/api/auth/me", { token: attackerToken });
    assert.equal(lockedMe.status, 403);
    assert.equal(lockedMe.data.error.code, "ACCOUNT_LOCKED");

    // Evidence spoofing + REPRINT check using a newly placed COD order marked Delivered
    await apiJson("POST", "/api/cart/items", {
      token: buyerToken,
      body: { variantId: var2xl.variant_id, quantity: 1, printSide: "Mặt trước" },
    });
    const codCo = await apiJson("POST", "/api/checkout", {
      token: buyerToken,
      body: {
        addressId: addr1.data.address_id,
        shippingMethod: "STANDARD",
        paymentGateway: "COD",
        policyAccepted: true,
      },
    });
    assert.equal(codCo.status, 201);

    const po = await waitFor(
      async () => {
        const r = await query<{ production_order_id: string; partner_order_id: string | null; status: string }>(
          `SELECT production_order_id, partner_order_id, status FROM production_orders WHERE order_id = $1`,
          [codCo.data.orderId],
        );
        return r.rows[0];
      },
      (r) => Boolean(r && r.status === "Acknowledged"),
      8000,
    );
    assert.equal(po.status, "Acknowledged");

    // Simulate Packed -> Shipment created -> Delivered -> COD payment auto-settled to Success
    // Send callbacks directly to ephemeral apiBase so test verifies this build regardless of port 4000
    const sendSignedPartnerCb = async (status: "InProduction" | "Packed") => {
      const rawBody = JSON.stringify({
        partner_order_id: po.partner_order_id,
        production_order_id: po.production_order_id,
        status,
        note: `Stage A test callback ${status}`,
      });
      const ts = String(Math.floor(Date.now() / 1000));
      const evId = `ev_stagea_${status}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const sig = hmacSha256Hex(env.partnerWebhookSecret, `${ts}.${rawBody}`);
      return fetch(`${apiBase}/api/partner/callback`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Event-Id": evId,
          "X-Timestamp": ts,
          "X-Signature": sig,
        },
        body: rawBody,
      });
    };

    assert.equal((await sendSignedPartnerCb("InProduction")).status, 200);
    assert.equal((await sendSignedPartnerCb("Packed")).status, 200);

    const sh = await waitFor(
      async () => {
        const r = await query<{ tracking_number: string }>(`SELECT tracking_number FROM shipments WHERE order_id = $1`, [
          codCo.data.orderId,
        ]);
        return r.rows[0];
      },
      (r) => Boolean(r?.tracking_number),
      6000,
    );

    const sendSigned3plCb = async (status: "Delivered" | "PickedUp") => {
      const rawBody = JSON.stringify({
        tracking_number: sh.tracking_number,
        status,
        location: "TP. Hồ Chí Minh",
        description: `Stage A 3PL ${status}`,
      });
      const ts = String(Math.floor(Date.now() / 1000));
      const evId = `ev_stagea_3pl_${status}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const sig = hmacSha256Hex(env.threeplWebhookSecret, `${ts}.${rawBody}`);
      return fetch(`${apiBase}/api/3pl/callback`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Event-Id": evId,
          "X-Timestamp": ts,
          "X-Signature": sig,
        },
        body: rawBody,
      });
    };

    const deliveredRes = await sendSigned3plCb("Delivered");
    assert.equal(deliveredRes.status, 200);

    // Verify COD payment settled to Success & PickedUp after Delivered is ignored
    const codPayStatus = await query<{ status: string }>(`SELECT status FROM payments WHERE order_id = $1`, [
      codCo.data.orderId,
    ]);
    assert.equal(codPayStatus.rows[0].status, "Success");
    const stale3plResp = await sendSigned3plCb("PickedUp");
    const stale3pl = (await stale3plResp.json()) as { ignored?: boolean; reason?: string };
    assert.equal(stale3plResp.status, 200);
    assert.equal(stale3pl.ignored, true);

    // Arbitrary evidenceKeys injection rejected -> 400
    const badEvForm = new FormData();
    badEvForm.append("orderId", codCo.data.orderId);
    badEvForm.append("reasonCode", "PRINT_DEFECT");
    badEvForm.append("reasonDetail", "Test spoofed evidence key");
    badEvForm.append("evidenceKeys", JSON.stringify([{ fileKey: "designs/saigon-after-dark-v1.png" }]));
    const badEvRes = await fetch(`${apiBase}/api/returns`, {
      method: "POST",
      headers: { Authorization: `Bearer ${buyerToken}` },
      body: badEvForm,
    });
    assert.equal(badEvRes.status, 400);

    // Return window expired (> 7 days) rejected with 400 RETURN_WINDOW_EXPIRED
    await query(`UPDATE shipments SET delivered_at = NOW() - interval '8 days' WHERE order_id = $1`, [
      codCo.data.orderId,
    ]);
    try {
      const expiredForm = new FormData();
      expiredForm.append("orderId", codCo.data.orderId);
      expiredForm.append("reasonCode", "PRINT_DEFECT");
      expiredForm.append("reasonDetail", "Quá hạn 7 ngày");
      const expiredRes = await fetch(`${apiBase}/api/returns`, {
        method: "POST",
        headers: { Authorization: `Bearer ${buyerToken}` },
        body: expiredForm,
      });
      const expiredData = await expiredRes.json();
      assert.equal(expiredRes.status, 400);
      assert.equal(expiredData.error.code, "RETURN_WINDOW_EXPIRED");
    } finally {
      await query(`UPDATE shipments SET delivered_at = NOW() WHERE order_id = $1`, [codCo.data.orderId]);
    }

    // Valid PNG magic-byte evidence with REPRINT resolution -> creates reprint production order with ZERO refund
    const pngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    const rrForm = new FormData();
    rrForm.append("orderId", codCo.data.orderId);
    rrForm.append("reasonCode", "PRINT_DEFECT");
    rrForm.append("reasonDetail", "Mực in bị lem cần in lại");
    rrForm.append("resolutionType", "REPRINT");
    rrForm.append("evidences", new Blob([pngHeader], { type: "image/png" }), "proof.png");
    const rrRes = await fetch(`${apiBase}/api/returns`, {
      method: "POST",
      headers: { Authorization: `Bearer ${buyerToken}` },
      body: rrForm,
    }).then((r) => r.json());

    const opsLogin = await apiJson("POST", "/api/auth/login", {
      body: { email: "ops@teecraft.vn", password: "teecraft123" },
    });
    const decReprint = await apiJson("POST", `/api/admin/returns/${rrRes.returnRequestId}/decision`, {
      token: opsLogin.data.token,
      body: { decision: "APPROVE", faultParty: "FACTORY", resolutionType: "REPRINT" },
    });
    assert.equal(decReprint.status, 200, JSON.stringify(decReprint.data));
    assert.equal(decReprint.data.resolutionType, "REPRINT");

    const refundsCount = await query<{ cnt: string }>(`SELECT count(*) AS cnt FROM refunds WHERE order_id = $1`, [
      codCo.data.orderId,
    ]);
    assert.equal(Number(refundsCount.rows[0].cnt), 0, "REPRINT must never create a monetary refund");

    const poCount = await query<{ cnt: string }>(
      `SELECT count(*) AS cnt FROM production_orders WHERE order_id = $1 AND is_reprint = TRUE`,
      [codCo.data.orderId],
    );
    assert.equal(Number(poCount.rows[0].cnt), 1, "REPRINT must dispatch a new production_orders record");

    // Cleanup synthetic users/carts carefully (restore attacker unlock or remove unused rows? Leave DB triggers intact; cleanup test stock delta)
    await query(`UPDATE product_variants SET stock = stock + 1 WHERE variant_id = $1`, [var2xl.variant_id]);
    assert.ok(buyerId);
  });

  test("A3. Multi-factory Partner Settlement isolates totals per partner_id", async () => {
    const opsLogin = await apiJson("POST", "/api/auth/login", {
      body: { email: "ops@teecraft.vn", password: "teecraft123" },
    });
    assert.equal(opsLogin.status, 200);

    const set1 = await apiJson("POST", "/api/admin/finance/settlements", {
      token: opsLogin.data.token,
      body: { partnerType: "FACTORY", partnerCode: "COOLXPRINT", periodStart: "2026-12-01", periodEnd: "2026-12-31" },
    });
    const set2 = await apiJson("POST", "/api/admin/finance/settlements", {
      token: opsLogin.data.token,
      body: { partnerType: "FACTORY", partnerCode: "INNHANHSG", periodStart: "2026-12-01", periodEnd: "2026-12-31" },
    });
    assert.equal(set1.status, 200);
    assert.equal(set2.status, 200);
    // INNHANHSG has 0 dispatched jobs in DB so its net_payable must be 0, never polluted by COOLXPRINT
    assert.equal(Number(set2.data.settlement.gross_payable), 0);
  });
});
