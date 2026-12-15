import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { pool, query } from "../src/infra/db.js";
import { getSignedPrivateUrl } from "../src/infra/minio.js";
import { redis } from "../src/infra/redis.js";
import { ThreePlAdapterRegistry } from "../src/modules/p4/threepl-adapter.js";

const MOCK_BASE = "http://127.0.0.1:4010";

let apiBase = "";
let mockProc: ChildProcess | null = null;
let startedMockOurselves = false;
let apiServer: http.Server | null = null;
let container: ReturnType<typeof createApp>;

const createdOrderIds: string[] = [];
const createdUserIds: string[] = [];

async function apiJson<T = any>(
  method: string,
  route: string,
  options: { token?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; data: T }> {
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
  return { status: res.status, data };
}

describe("TeeCraft Stage D Production Payments, Expiration, Shipping & 3PL", () => {
  before(async () => {
    let mockUp = false;
    try {
      mockUp = (await fetch(`${MOCK_BASE}/health`)).ok;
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
      for (let i = 0; i < 60; i++) {
        try {
          if ((await fetch(`${MOCK_BASE}/health`)).ok) break;
        } catch {
          // retry
        }
        await new Promise((r) => setTimeout(r, 100));
      }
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
    for (const orderId of createdOrderIds) {
      await query(`DELETE FROM financial_ledger_entries WHERE order_id = $1`, [orderId]).catch(() => {});
      await query(`DELETE FROM refunds WHERE order_id = $1`, [orderId]).catch(() => {});
      await query(`DELETE FROM payments WHERE order_id = $1`, [orderId]).catch(() => {});
      await query(
        `DELETE FROM tracking_history WHERE shipment_id IN (SELECT shipment_id FROM shipments WHERE order_id = $1)`,
        [orderId],
      ).catch(() => {});
      await query(`DELETE FROM shipments WHERE order_id = $1`, [orderId]).catch(() => {});
      await query(
        `DELETE FROM webhook_logs WHERE production_order_id IN (SELECT production_order_id FROM production_orders WHERE order_id = $1)`,
        [orderId],
      ).catch(() => {});
      await query(
        `DELETE FROM production_status_history WHERE production_order_id IN (SELECT production_order_id FROM production_orders WHERE order_id = $1)`,
        [orderId],
      ).catch(() => {});
      await query(
        `DELETE FROM production_items WHERE production_order_id IN (SELECT production_order_id FROM production_orders WHERE order_id = $1)`,
        [orderId],
      ).catch(() => {});
      await query(`DELETE FROM production_orders WHERE order_id = $1`, [orderId]).catch(() => {});
      await query(`DELETE FROM notifications WHERE order_id = $1`, [orderId]).catch(() => {});
      await query(`DELETE FROM order_items WHERE order_id = $1`, [orderId]).catch(() => {});
      await query(`DELETE FROM orders WHERE order_id = $1`, [orderId]).catch(() => {});
    }
    for (const uid of createdUserIds) {
      await query(`DELETE FROM addresses WHERE user_id = $1`, [uid]).catch(() => {});
      await query(`DELETE FROM cart_items WHERE cart_id IN (SELECT cart_id FROM carts WHERE user_id = $1)`, [uid]).catch(() => {});
      await query(`DELETE FROM carts WHERE user_id = $1`, [uid]).catch(() => {});
      await query(`DELETE FROM users WHERE user_id = $1`, [uid]).catch(() => {});
    }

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

  test("D1. Dynamic provincial shipping quote, VietQR bank auto-reconciliation webhook & S3 public signed URL", async () => {
    const qHcm = await apiJson("GET", "/api/shipping/quote?province=TP.%20H%E1%BB%93%20Ch%C3%AD%20Minh&subtotal=329000&method=STANDARD");
    assert.equal(qHcm.status, 200);
    assert.equal(qHcm.data.shippingFee, 30000);
    assert.equal(qHcm.data.zone, "LOCAL_HCM");

    const qHn = await apiJson("GET", "/api/shipping/quote?province=H%C3%A0%20N%E1%BB%99i&subtotal=329000&method=STANDARD");
    assert.equal(qHn.status, 200);
    assert.equal(qHn.data.shippingFee, 35000);
    assert.equal(qHn.data.zone, "METRO");

    const qProvExp = await apiJson("GET", "/api/shipping/quote?province=Ngh%E1%BB%87%20An&subtotal=329000&method=EXPRESS");
    assert.equal(qProvExp.status, 200);
    assert.equal(qProvExp.data.shippingFee, 55000);
    assert.equal(qProvExp.data.zone, "PROVINCE");

    const qFree = await apiJson("GET", "/api/shipping/quote?province=Ngh%E1%BB%87%20An&subtotal=520000&method=STANDARD");
    assert.equal(qFree.status, 200);
    assert.equal(qFree.data.shippingFee, 0);

    // Public S3 presigned URL rewrite
    const signed = await getSignedPrivateUrl("designs/stage-d-sample.png", 900, "https://cdn.teecraft.vn");
    assert.ok(signed.url.startsWith("https://cdn.teecraft.vn/"), `Expected public CDN URL, got: ${signed.url}`);

    // Register buyer + checkout with VIETQR to Nghệ An -> expect 40000 shipping fee
    const buyerReg = await apiJson("POST", "/api/auth/register", {
      body: {
        email: `staged.d1.${Date.now()}@test.teecraft.vn`,
        fullName: "Stage D Buyer",
        phone: "0907778889",
        password: "Password123!",
        consentNd13: true,
      },
    });
    assert.equal(buyerReg.status, 201);
    const token = buyerReg.data.token as string;
    createdUserIds.push(buyerReg.data.user.userId);

    const addrRes = await apiJson("POST", "/api/addresses", {
      token,
      body: {
        recipientName: "Stage D Recipient",
        phone: "0907778889",
        streetAddress: "12 Quang Trung",
        district: "TP. Vinh",
        province: "Nghệ An",
        isDefault: true,
      },
    });
    assert.equal(addrRes.status, 201);

    const shopRes = await apiJson("GET", "/api/shop/products");
    const prod = shopRes.data.items[0];
    const detail = await apiJson("GET", `/api/shop/products/${prod.product_id}`);
    const variantId = detail.data.variants.find((v: any) => v.is_available && v.stock >= 5).variant_id;
    const stockBeforeD1 = detail.data.variants.find((v: any) => v.variant_id === variantId).stock;

    await apiJson("POST", "/api/cart/items", {
      token,
      body: { variantId, quantity: 1, printSide: "Mặt trước" },
    });

    const coRes = await apiJson("POST", "/api/checkout", {
      token,
      body: {
        addressId: addrRes.data.address_id,
        shippingMethod: "STANDARD",
        paymentGateway: "VIETQR",
        policyAccepted: true,
      },
    });
    assert.equal(coRes.status, 201, JSON.stringify(coRes.data));
    assert.equal(Number(coRes.data.shippingFee), 40000);
    createdOrderIds.push(coRes.data.orderId);
    await query(`UPDATE product_variants SET stock = $2 WHERE variant_id = $1`, [
      variantId,
      stockBeforeD1,
    ]);
    const orderCode = coRes.data.orderCode as string;
    const totalAmount = Number(coRes.data.totalAmount);

    // Reject unauthorized webhook token
    const badAuth = await apiJson("POST", "/api/payments/vietqr/webhook", {
      headers: { Authorization: "Bearer wrong_token_value" },
      body: { id: `tx-bad-${Date.now()}`, content: orderCode, transferAmount: totalAmount },
    });
    assert.equal(badAuth.status, 401);

    // Reject underpaid amount
    const underpaid = await apiJson("POST", "/api/payments/vietqr/webhook", {
      headers: { Authorization: `Bearer ${env.vietqrWebhookToken}` },
      body: { id: `tx-low-${Date.now()}`, content: `CK ${orderCode}`, transferAmount: totalAmount - 10000 },
    });
    assert.equal(underpaid.status, 400);

    // Accept hyphen-stripped VN banking memo (e.g. TC2026ABCDEF12) & auto-approve order
    const bankTxId = `sepay_${Date.now()}`;
    const memoNoHyphen = `NGUYEN VAN A CHUYEN KHOAN ${orderCode.replace(/-/g, "")} VCB`;
    const okHook = await apiJson("POST", "/api/payments/vietqr/webhook", {
      headers: { Authorization: `Bearer ${env.vietqrWebhookToken}` },
      body: { id: bankTxId, content: memoNoHyphen, transferAmount: totalAmount, gateway: "Vietcombank" },
    });
    assert.equal(okHook.status, 200, JSON.stringify(okHook.data));
    assert.equal(okHook.data.action, "CONFIRMED_BY_VIETQR_WEBHOOK");

    // Duplicate delivery is strictly idempotent
    const dupHook = await apiJson("POST", "/api/payments/vietqr/webhook", {
      headers: { Authorization: `Bearer ${env.vietqrWebhookToken}` },
      body: { id: bankTxId, content: memoNoHyphen, transferAmount: totalAmount, gateway: "Vietcombank" },
    });
    assert.equal(dupHook.status, 200);
    assert.equal(dupHook.data.duplicate, true);
    assert.equal(dupHook.data.action, "NO_OP_IDEMPOTENT");

    const dbOrd = await query<{ status: string; approval_actor: string }>(
      `SELECT status, approval_actor FROM orders WHERE order_id = $1`,
      [coRes.data.orderId],
    );
    assert.equal(dbOrd.rows[0].status, "Approved");
    assert.equal(dbOrd.rows[0].approval_actor, "VIETQR_AUTO");
  });

  test("D2 & D3. PendingPayment auto-expiration restores variant stock (preserving COD) & 3PL GHN/GHTK registry", async () => {
    const buyerReg = await apiJson("POST", "/api/auth/register", {
      body: {
        email: `staged.d2.${Date.now()}@test.teecraft.vn`,
        fullName: "Stage D Expire Buyer",
        phone: "0908889990",
        password: "Password123!",
        consentNd13: true,
      },
    });
    assert.equal(buyerReg.status, 201);
    const token = buyerReg.data.token as string;
    createdUserIds.push(buyerReg.data.user.userId);

    const addrRes = await apiJson("POST", "/api/addresses", {
      token,
      body: {
        recipientName: "Stage D Expire",
        phone: "0908889990",
        streetAddress: "50 Pasteur",
        district: "Quận 1",
        province: "TP. Hồ Chí Minh",
        isDefault: true,
      },
    });
    assert.equal(addrRes.status, 201);

    const shopRes = await apiJson("GET", "/api/shop/products");
    const prod = shopRes.data.items[1] || shopRes.data.items[0];
    const detail = await apiJson("GET", `/api/shop/products/${prod.product_id}`);
    const variant = detail.data.variants.find((v: any) => v.is_available && v.stock >= 10);
    const stockInitial = Number(variant.stock);

    // Order A: VNPAY unpaid PendingPayment (qty 2)
    await apiJson("POST", "/api/cart/items", {
      token,
      body: { variantId: variant.variant_id, quantity: 2, printSide: "Mặt trước" },
    });
    const ordUnpaid = await apiJson("POST", "/api/checkout", {
      token,
      body: {
        addressId: addrRes.data.address_id,
        shippingMethod: "STANDARD",
        paymentGateway: "VNPAY",
        policyAccepted: true,
      },
    });
    assert.equal(ordUnpaid.status, 201);
    createdOrderIds.push(ordUnpaid.data.orderId);

    // Order B: separate buyer COD Approved (qty 1) so buyer1's unpaid cart does not merge
    const buyer2Reg = await apiJson("POST", "/api/auth/register", {
      body: {
        email: `staged.d2.cod.${Date.now()}@test.teecraft.vn`,
        fullName: "Stage D COD Buyer",
        phone: "0908889991",
        password: "Password123!",
        consentNd13: true,
      },
    });
    assert.equal(buyer2Reg.status, 201);
    const token2 = buyer2Reg.data.token as string;
    createdUserIds.push(buyer2Reg.data.user.userId);
    const addr2Res = await apiJson("POST", "/api/addresses", {
      token: token2,
      body: {
        recipientName: "Stage D COD",
        phone: "0908889991",
        streetAddress: "52 Pasteur",
        district: "Quận 1",
        province: "TP. Hồ Chí Minh",
        isDefault: true,
      },
    });
    assert.equal(addr2Res.status, 201);

    await apiJson("POST", "/api/cart/items", {
      token: token2,
      body: { variantId: variant.variant_id, quantity: 1, printSide: "Mặt trước" },
    });
    const ordCod = await apiJson("POST", "/api/checkout", {
      token: token2,
      body: {
        addressId: addr2Res.data.address_id,
        shippingMethod: "STANDARD",
        paymentGateway: "COD",
        policyAccepted: true,
      },
    });
    assert.equal(ordCod.status, 201);
    createdOrderIds.push(ordCod.data.orderId);

    // Stock decremented by 2 + 1 = 3
    const stockMid = await query<{ stock: number }>(
      `SELECT stock FROM product_variants WHERE variant_id = $1`,
      [variant.variant_id],
    );
    assert.equal(Number(stockMid.rows[0].stock), stockInitial - 3);

    // Backdate both orders past 30m TTL
    await query(
      `UPDATE orders SET created_at = NOW() - interval '45 minutes' WHERE order_id IN ($1, $2)`,
      [ordUnpaid.data.orderId, ordCod.data.orderId],
    );

    const expRes = await container.p2Service.expireUnpaidPendingOrders(30);
    assert.ok(expRes.canceledOrderCodes.includes(ordUnpaid.data.orderCode));
    assert.ok(!expRes.canceledOrderCodes.includes(ordCod.data.orderCode));

    const ordACheck = await query<{ status: string }>(`SELECT status FROM orders WHERE order_id = $1`, [
      ordUnpaid.data.orderId,
    ]);
    const ordBCheck = await query<{ status: string }>(`SELECT status FROM orders WHERE order_id = $1`, [
      ordCod.data.orderId,
    ]);
    assert.equal(ordACheck.rows[0].status, "Canceled");
    assert.equal(ordBCheck.rows[0].status, "Approved");

    // Verify 2 units restored -> remaining deduction is only 1 (from COD)
    const stockFinal = await query<{ stock: number }>(
      `SELECT stock FROM product_variants WHERE variant_id = $1`,
      [variant.variant_id],
    );
    assert.equal(Number(stockFinal.rows[0].stock), stockInitial - 1);

    // Restore COD stock manually in test cleanup so seeded variant stock stays exact
    await query(`UPDATE product_variants SET stock = $2 WHERE variant_id = $1`, [
      variant.variant_id,
      stockInitial,
    ]);

    // 3PL Registry verification (GHN/GHTK graceful fallback when tokens unset)
    const reg = new ThreePlAdapterRegistry();
    const ghnAdapter = reg.get("GHN");
    const ghtkAdapter = reg.get("GHTK");
    assert.equal(ghnAdapter.carrierCode, "GHN");
    assert.equal(ghtkAdapter.carrierCode, "GHTK");
    const ghnRes = await ghnAdapter.createShipment({
      orderId: ordCod.data.orderId,
      orderCode: ordCod.data.orderCode,
      shippingAddressSnapshot: { recipient: "Stage D", province: "TP. Hồ Chí Minh" },
      insuredValue: 0,
      items: [{ sku: "SKU-TEST", quantity: 1 }],
    });
    assert.ok(ghnRes.trackingNumber.length > 3);
  });
});
