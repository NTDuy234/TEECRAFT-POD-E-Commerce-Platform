import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import http from "node:http";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import zlib from "node:zlib";
import { createApp } from "../src/app.js";
import { pool, query, withUnitOfWork } from "../src/infra/db.js";
import { redis } from "../src/infra/redis.js";

const MOCK_BASE = "http://127.0.0.1:4010";

let apiBase = "";
let mockProc: ChildProcess | null = null;
let startedMockOurselves = false;
let apiServer: http.Server | null = null;
let container: ReturnType<typeof createApp>;

const createdOrderIds: string[] = [];
const createdDesignIds: string[] = [];
const createdUserIds: string[] = [];
const createdSettlementIds: string[] = [];

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, c]);
}

function buildTestPng(width: number, height: number, dpi: number, salt = "stagec"): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const ppu = Math.round(dpi / 0.0254);
  const phys = Buffer.alloc(9);
  phys.writeUInt32BE(ppu, 0);
  phys.writeUInt32BE(ppu, 4);
  phys[8] = 1;
  const text = makePngChunk("tEXt", Buffer.from(`TeeCraft\x00${salt}-${Date.now()}-${Math.random()}`, "utf8"));
  const idat = makePngChunk("IDAT", zlib.deflateSync(Buffer.from([0, 255, 0, 0, 255])));
  const iend = makePngChunk("IEND", Buffer.alloc(0));
  return Buffer.concat([sig, makePngChunk("IHDR", ihdr), makePngChunk("pHYs", phys), text, idat, iend]);
}

async function apiJson<T = any>(
  method: string,
  route: string,
  options: { token?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ status: number; data: T }> {
  const res = await fetch(`${apiBase}${route}`, {
    method,
    headers: {
      ...(options.body && !(options.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers || {}),
    },
    body:
      options.body instanceof FormData
        ? options.body
        : options.body
          ? JSON.stringify(options.body)
          : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

async function loginAs(email: string, password = "teecraft123") {
  const res = await apiJson<{ token: string; user: { userId: string; role: string } }>(
    "POST",
    "/api/auth/login",
    { body: { email, password } },
  );
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(res.data)}`);
  return res.data;
}

async function waitFor<T>(fn: () => Promise<T>, predicate: (v: T) => boolean, timeoutMs = 8000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last!: T;
  while (Date.now() < deadline) {
    last = await fn();
    if (predicate(last)) return last;
    await new Promise((r) => setTimeout(r, 100));
  }
  return last;
}

describe("TeeCraft Stage C Staff & Partner Portals (P1 / P3 / P4)", () => {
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
    for (const orderId of createdOrderIds) {
      await query(`DELETE FROM financial_ledger_entries WHERE order_id = $1`, [orderId]).catch(() => {});
      await query(`DELETE FROM refunds WHERE order_id = $1`, [orderId]).catch(() => {});
      await query(`DELETE FROM payments WHERE order_id = $1`, [orderId]).catch(() => {});
      await query(
        `DELETE FROM return_evidences WHERE return_request_id IN (SELECT return_request_id FROM return_requests WHERE order_id = $1)`,
        [orderId],
      ).catch(() => {});
      await query(`DELETE FROM return_requests WHERE order_id = $1`, [orderId]).catch(() => {});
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
    for (const sid of createdSettlementIds) {
      await query(`DELETE FROM partner_settlements WHERE settlement_id = $1`, [sid]).catch(() => {});
    }
    for (const designId of createdDesignIds) {
      await query(
        `DELETE FROM notifications WHERE payload_summary::text LIKE $1`,
        [`%${designId}%`],
      ).catch(() => {});
      await query(
        `DELETE FROM approval_logs WHERE approval_id IN (SELECT approval_id FROM approvals WHERE design_version_id IN (SELECT version_id FROM design_versions WHERE design_id = $1))`,
        [designId],
      ).catch(() => {});
      await query(
        `DELETE FROM approvals WHERE design_version_id IN (SELECT version_id FROM design_versions WHERE design_id = $1)`,
        [designId],
      ).catch(() => {});
      await query(
        `DELETE FROM product_variants WHERE product_id IN (SELECT product_id FROM products WHERE design_id = $1)`,
        [designId],
      ).catch(() => {});
      await query(`DELETE FROM products WHERE design_id = $1`, [designId]).catch(() => {});
      await query(
        `DELETE FROM mockups WHERE version_id IN (SELECT version_id FROM design_versions WHERE design_id = $1)`,
        [designId],
      ).catch(() => {});
      await query(`DELETE FROM design_tags WHERE design_id = $1`, [designId]).catch(() => {});
      await query(`UPDATE designs SET current_version_id = NULL WHERE design_id = $1`, [designId]).catch(() => {});
      await query(`DELETE FROM design_versions WHERE design_id = $1`, [designId]).catch(() => {});
      await query(`DELETE FROM designs WHERE design_id = $1`, [designId]).catch(() => {});
    }
    for (const uid of createdUserIds) {
      await query(`DELETE FROM auth_otp_tokens WHERE user_id = $1`, [uid]).catch(() => {});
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

  test("Factory review: pending only, accept/reject once, reconcile posted amounts", async () => {
    const ops = await loginAs("ops@teecraft.vn");
    const customer = await loginAs("hamy@example.com");
    const denied = await apiJson("GET", "/api/admin/factory/earnings", { token: customer.token });
    assert.equal(denied.status, 403);
    const { p2Service, p3Service, p4Service } = container;
    const rollback = new Error("rollback test data");
    for (const accept of [true, false]) {
      await assert.rejects(withUnitOfWork(async () => {
        const { rows } = await query(
          `SELECT po.production_order_id, po.order_id, o.user_id
           FROM production_orders po JOIN orders o USING (order_id)
           JOIN payments pay USING (order_id)
           WHERE po.status = 'Acknowledged' AND o.status = 'Approved' AND NOT po.is_reprint
             AND pay.gateway = 'COD' AND pay.status = 'Pending'
             AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.order_id AND p.status = 'Success')
             AND NOT EXISTS (SELECT 1 FROM factory_revoke_requests r WHERE r.production_order_id = po.production_order_id)
           LIMIT 1`,
        );
        assert.ok(rows[0], "Requires the seeded COD job from the TeeCraft database dump");
        const { production_order_id: id, order_id: orderId, user_id: user } = rows[0];
        const decide = () => p4Service.decideFactoryRevoke(orderId, id, ops.user.userId, "OPS", accept);
        await assert.rejects(decide(), { code: "NO_PENDING_REVOKE" });
        for (let i = 0; i < 2; i++) {
          const result = await p4Service.revokeCustomerOrder(orderId, user, "CUSTOMER", "Test", true);
          assert.ok("pending" in result && result.pending);
        }
        const list = await p3Service.listProductionOrders();
        assert.equal(list.filter(row => row.production_order_id === id && row.revoke_reason === "Test").length, 1);
        assert.equal((await decide()).canceled, accept);
        await assert.rejects(decide(), { code: "NO_PENDING_REVOKE" });
        const order = (await p2Service.listCustomerOrders(user)).find(row => row.order_id === orderId);
        assert.equal(order?.revoke_status, accept ? "ACCEPT" : "REJECT");
        assert.equal(order?.production_status, accept ? "Revoked" : "InProduction");
        assert.equal(order?.status, accept ? "Canceled" : "InProduction");
        assert.equal(order?.payment_status, accept ? "Failed" : "Pending");
        const ledger = await p4Service.factoryEarnings();
        const excluded = new Set(list.filter(row => ["Revoked", "FailedFinal"].includes(row.status))
          .map(row => row.production_order_id));
        assert.ok(ledger.every(row => !excluded.has(row.production_order_id)));
        assert.ok(ledger.some(row => Number(row.deduction) > 0));
        throw rollback;
      }), (err) => err === rollback);
    }
  });

  test("C1. P1 Designer Studio upload/mockup/submit -> P3 SHTT review/logs -> DL-07 takedown -> Designer earnings", async () => {
    const designer = await loginAs("linh.nguyen@studio.vn");
    const reviewer = await loginAs("reviewer@teecraft.vn");

    const meta = await apiJson("GET", "/api/designer/meta", { token: designer.token });
    assert.equal(meta.status, 200);
    assert.ok(meta.data.categories.length > 0);
    assert.ok(meta.data.blankProducts.length >= 9);
    const categoryId = meta.data.categories[0].category_id as string;
    const blankProductId = meta.data.blankProducts[0].blank_product_id as string;

    // Reject low-res <2400px PNG
    const badForm = new FormData();
    badForm.append("file", new Blob([buildTestPng(800, 800, 300, "lowres")], { type: "image/png" }), "low.png");
    badForm.append("title", "Low Res Artwork");
    badForm.append("categoryId", categoryId);
    const badUpload = await apiJson("POST", "/api/designer/designs/upload", {
      token: designer.token,
      body: badForm,
    });
    assert.equal(badUpload.status, 422);

    // Upload valid >=2400px 300DPI PNG
    const title = `Stage C Artwork ${Date.now()}`;
    const okForm = new FormData();
    okForm.append("file", new Blob([buildTestPng(2600, 3200, 300, "stagec-c1")], { type: "image/png" }), "art.png");
    okForm.append("title", title);
    okForm.append("categoryId", categoryId);
    okForm.append("license", "Tác giả sở hữu toàn bộ bản quyền");
    okForm.append("tags", "streetwear");
    const okUpload = await apiJson("POST", "/api/designer/designs/upload", {
      token: designer.token,
      body: okForm,
    });
    assert.equal(okUpload.status, 201, JSON.stringify(okUpload.data));
    const designId = okUpload.data.designId as string;
    createdDesignIds.push(designId);
    assert.equal(okUpload.data.versionNo, 1);

    const ownerSigned = await apiJson("GET", `/api/designer/designs/${designId}/signed-url`, {
      token: designer.token,
    });
    assert.equal(ownerSigned.status, 200);
    assert.ok(String(ownerSigned.data.url).startsWith("http"));

    const mockupRes = await apiJson("POST", `/api/designer/designs/${designId}/mockups`, {
      token: designer.token,
      body: {
        blankProductId,
        placement: "FRONT",
        color: "Đen Classic",
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        rotationDeg: 0,
        isPrimary: true,
      },
    });
    assert.equal(mockupRes.status, 201, JSON.stringify(mockupRes.data));

    const submitRes = await apiJson("POST", `/api/designer/designs/${designId}/submit`, {
      token: designer.token,
      body: { basePrice: 329000, license: "Tác giả sở hữu toàn bộ bản quyền" },
    });
    assert.equal(submitRes.status, 200, JSON.stringify(submitRes.data));
    const approvalId = submitRes.data.approvalId as string;
    assert.ok(approvalId);

    const myDesigns = await apiJson("GET", "/api/designer/designs", { token: designer.token });
    assert.equal(myDesigns.status, 200);
    const mine = myDesigns.data.items.find((d: any) => d.design_id === designId);
    assert.ok(mine);
    assert.equal(mine.status, "Submitted");
    assert.ok(mine.mockup_id);
    assert.equal(typeof mine.sold_count, "number");

    // Reviewer SHTT: 15m Signed URL + incomplete checklist blocked + 5/5 approve
    const revSigned = await apiJson("GET", `/api/admin/review/designs/${approvalId}/signed-url`, {
      token: reviewer.token,
    });
    assert.equal(revSigned.status, 200, JSON.stringify(revSigned.data));
    assert.equal(revSigned.data.expiresInSeconds, 900);

    const badChecklist = await apiJson("POST", `/api/admin/review/designs/${approvalId}/approve`, {
      token: reviewer.token,
      body: { checklist: { c1: true, c2: true } },
    });
    assert.equal(badChecklist.status, 400);

    const appRes = await apiJson("POST", `/api/admin/review/designs/${approvalId}/approve`, {
      token: reviewer.token,
      body: {
        checklist: { c1: true, c2: true, c3: true, c4: true, c5: true },
        note: "Stage C verified 5/5",
      },
    });
    assert.equal(appRes.status, 200, JSON.stringify(appRes.data));

    const logsRes = await apiJson("GET", "/api/admin/review/logs", { token: reviewer.token });
    assert.equal(logsRes.status, 200);
    assert.ok(logsRes.data.items.some((l: any) => l.design_id === designId && l.action === "APPROVED"));

    // Verify published in catalog, place customer order, then test DL-07 Takedown
    // The approval event publishes the product and variants asynchronously.
    let pubProd: { product_id: string } | undefined;
    for (let attempt = 0; attempt < 30 && !pubProd; attempt++) {
      if (attempt) await new Promise((resolve) => setTimeout(resolve, 100));
      const shopList = await apiJson("GET", `/api/shop/products?search=${encodeURIComponent(title)}`);
      assert.equal(shopList.status, 200);
      pubProd = shopList.data.items.find((p: { design_id: string }) => p.design_id === designId);
    }
    assert.ok(pubProd, "Approved design must appear in /api/shop/products");

    const pubDetail = await apiJson("GET", `/api/shop/products/${pubProd.product_id}`);
    assert.equal(pubDetail.status, 200);
    const variantId = pubDetail.data.variants[0].variant_id as string;

    const buyerReg = await apiJson("POST", "/api/auth/register", {
      body: {
        email: `stagec.c1.${Date.now()}@test.teecraft.vn`,
        fullName: "Stage C Buyer",
        phone: "0905123123",
        password: "Password123!",
        consentNd13: true,
      },
    });
    assert.equal(buyerReg.status, 201);
    const buyerToken = buyerReg.data.token as string;
    createdUserIds.push(buyerReg.data.user.userId);

    const addrRes = await apiJson("POST", "/api/addresses", {
      token: buyerToken,
      body: {
        recipientName: "Stage C Buyer",
        phone: "0905123123",
        streetAddress: "10 Nguyễn Huệ",
        district: "Quận 1",
        province: "TP. Hồ Chí Minh",
        isDefault: true,
      },
    });
    assert.equal(addrRes.status, 201);
    await apiJson("POST", "/api/cart/items", {
      token: buyerToken,
      body: { variantId, quantity: 1, printSide: "Mặt trước" },
    });
    const coRes = await apiJson("POST", "/api/checkout", {
      token: buyerToken,
      body: {
        addressId: addrRes.data.address_id,
        shippingMethod: "STANDARD",
        paymentGateway: "VNPAY",
        policyAccepted: true,
      },
    });
    assert.equal(coRes.status, 201);
    createdOrderIds.push(coRes.data.orderId);
    await apiJson("POST", "/api/payments/sandbox/trigger", {
      token: buyerToken,
      body: { orderCode: coRes.data.orderCode, outcome: "Success", gateway: "VNPAY" },
    });

    const takedownRes = await apiJson("POST", `/api/admin/review/designs/${designId}/takedown`, {
      token: reviewer.token,
      body: {
        reasonCode: "IP_VIOLATION",
        reasonDetail: "Kiểm thử gỡ khẩn cấp DL-07 cho đơn đã thanh toán",
        evidenceUrl: "https://example.com/dmca-proof",
      },
    });
    assert.equal(takedownRes.status, 200, JSON.stringify(takedownRes.data));
    assert.equal(takedownRes.data.status, "TakenDown");
    assert.ok(takedownRes.data.affectedOrders.length >= 1);

    const earnRes = await apiJson("GET", "/api/designer/earnings", { token: designer.token });
    assert.equal(earnRes.status, 200);
    assert.ok(typeof earnRes.data.summary.onHoldAmount === "number");
    assert.ok(Array.isArray(earnRes.data.ledgerEntries));
  });

  test("C2 & C3. Orders dispatch -> Factory 24h Signed URL & HMAC advance -> 3PL G4 Reship -> Escrow T+7 & Return Evidence", async () => {
    const ops = await loginAs("ops@teecraft.vn");
    const admin = await loginAs("admin@teecraft.vn");

    const shopRes = await apiJson("GET", "/api/shop/products");
    assert.equal(shopRes.status, 200);
    const prod = shopRes.data.items[0];
    assert.ok(prod);
    const detail = await apiJson("GET", `/api/shop/products/${prod.product_id}`);
    const variantId = detail.data.variants.find((v: any) => v.is_available && v.stock > 0).variant_id;

    const buyerReg = await apiJson("POST", "/api/auth/register", {
      body: {
        email: `stagec.c2.${Date.now()}@test.teecraft.vn`,
        fullName: "Stage C Ops Buyer",
        phone: "0906111222",
        password: "Password123!",
        consentNd13: true,
      },
    });
    assert.equal(buyerReg.status, 201);
    const buyerToken = buyerReg.data.token as string;
    createdUserIds.push(buyerReg.data.user.userId);

    const addrRes = await apiJson("POST", "/api/addresses", {
      token: buyerToken,
      body: {
        recipientName: "Stage C Ops Buyer",
        phone: "0906111222",
        streetAddress: "99 Lê Lợi",
        district: "Quận 1",
        province: "TP. Hồ Chí Minh",
        isDefault: true,
      },
    });
    assert.equal(addrRes.status, 201);

    await apiJson("POST", "/api/cart/items", {
      token: buyerToken,
      body: { variantId, quantity: 1, printSide: "Mặt trước" },
    });
    const coRes = await apiJson("POST", "/api/checkout", {
      token: buyerToken,
      body: {
        addressId: addrRes.data.address_id,
        shippingMethod: "STANDARD",
        paymentGateway: "VNPAY",
        policyAccepted: true,
      },
    });
    assert.equal(coRes.status, 201);
    const orderId = coRes.data.orderId as string;
    createdOrderIds.push(orderId);

    const payRes = await apiJson("POST", "/api/payments/sandbox/trigger", {
      token: buyerToken,
      body: { orderCode: coRes.data.orderCode, outcome: "Success", gateway: "VNPAY" },
    });
    assert.equal(payRes.status, 200);

    // Wait briefly or trigger explicit manual dispatch endpoint
    const dispRes = await apiJson("POST", `/api/admin/orders/${orderId}/dispatch`, {
      token: ops.token,
    });
    assert.equal(dispRes.status, 200, JSON.stringify(dispRes.data));
    const poId = dispRes.data.productionOrderId as string;
    assert.ok(poId);

    // Check Admin orders & enriched production orders + 24h MinIO print-file Signed URL
    const adminOrders = await apiJson("GET", "/api/admin/orders", { token: ops.token });
    assert.equal(adminOrders.status, 200);
    assert.ok(adminOrders.data.items.some((o: any) => o.order_id === orderId));

    const printFiles = await apiJson("GET", `/api/admin/production/${poId}/signed-url`, {
      token: ops.token,
    });
    assert.equal(printFiles.status, 200, JSON.stringify(printFiles.data));
    assert.ok(printFiles.data.files.length >= 1);
    assert.equal(printFiles.data.files[0].expiresInSeconds, 86400);

    // Wait for BullMQ dispatch job to settle (avoid colliding mid-'Sending') & advance Production Order
    const poRow = await waitFor(
      async () => {
        const poList = await apiJson("GET", "/api/admin/production/orders", { token: ops.token });
        assert.equal(poList.status, 200);
        const found = poList.data.items.find((p: any) => p.production_order_id === poId);
        return found && found.status !== "Sending" ? found : null;
      },
      Boolean,
      5000,
    );
    assert.ok(poRow);
    assert.ok(Array.isArray(poRow.items) && poRow.items.length >= 1);
    assert.ok(Array.isArray(poRow.history));

    if (poRow.status !== "Acknowledged") {
      const ackRes = await apiJson("POST", `/api/admin/production/${poId}/advance`, {
        token: ops.token,
        body: { status: "Acknowledged" },
      });
      assert.equal(ackRes.status, 200, JSON.stringify(ackRes.data));
    }

    const inProdRes = await apiJson("POST", `/api/admin/production/${poId}/advance`, {
      token: ops.token,
      body: { status: "InProduction" },
    });
    assert.equal(inProdRes.status, 200, JSON.stringify(inProdRes.data));

    const packedRes = await apiJson("POST", `/api/admin/production/${poId}/advance`, {
      token: ops.token,
      body: { status: "Packed" },
    });
    assert.equal(packedRes.status, 200, JSON.stringify(packedRes.data));

    // Verify P4 Shipment auto-created -> run G4 3x DeliveryFailed -> Reship -> Delivered
    const shpRow = await waitFor(
      async () => {
        const res = await apiJson("GET", "/api/admin/shipments", { token: ops.token });
        return res.data.items?.find((s: any) => s.order_id === orderId) || null;
      },
      Boolean,
      5000,
    );
    assert.ok(shpRow, "Packed production order must auto-create P4 Shipment");
    const shipmentId = shpRow.shipment_id as string;

    const pickRes = await apiJson("POST", `/api/admin/shipments/${shipmentId}/advance`, {
      token: ops.token,
      body: { status: "PickedUp", location: "Bưu cục Quận 1" },
    });
    assert.equal(pickRes.status, 200, JSON.stringify(pickRes.data));

    for (let attempt = 1; attempt <= 3; attempt++) {
      const failRes = await apiJson("POST", `/api/admin/shipments/${shipmentId}/advance`, {
        token: ops.token,
        body: { status: "DeliveryFailed", description: `Khách vắng mặt lần ${attempt}` },
      });
      assert.equal(failRes.status, 200, JSON.stringify(failRes.data));
      assert.equal(failRes.data.failedAttempts, attempt);
      if (attempt === 3) assert.equal(failRes.data.alertG4Triggered, true);
    }

    const reshipRes = await apiJson("POST", `/api/admin/shipments/${shipmentId}/reship`, {
      token: ops.token,
      body: { faultParty: "CARRIER" },
    });
    assert.equal(reshipRes.status, 200, JSON.stringify(reshipRes.data));
    assert.equal(reshipRes.data.status, "InTransit");

    const delivRes = await apiJson("POST", `/api/admin/shipments/${shipmentId}/advance`, {
      token: ops.token,
      body: { status: "Delivered", location: "Quận 1, TP.HCM" },
    });
    assert.equal(delivRes.status, 200, JSON.stringify(delivRes.data));

    // Check P4 Finance overview + Escrow T+7 + Payouts + Partner Settlement
    const finRes = await apiJson("GET", "/api/admin/finance/overview", { token: admin.token });
    assert.equal(finRes.status, 200);
    assert.ok(finRes.data.recentLedger.some((l: any) => l.order_id === orderId));

    const partnersRes = await apiJson("GET", "/api/admin/partners", { token: ops.token });
    assert.equal(partnersRes.status, 200);
    const firstCode = partnersRes.data.items[0].code as string;

    const relRes = await apiJson("POST", "/api/admin/finance/release-escrow", {
      token: admin.token,
      body: { asOf: "2020-01-01T00:00:00Z" },
    });
    assert.equal(relRes.status, 200);

    const payoutRun = await apiJson("POST", "/api/admin/finance/payouts/run", {
      token: admin.token,
      body: { periodMonth: "2026-12" },
    });
    assert.equal(payoutRun.status, 200);

    const setRes = await apiJson("POST", "/api/admin/finance/settlements", {
      token: admin.token,
      body: {
        partnerType: "FACTORY",
        partnerCode: firstCode,
        periodStart: "2026-12-01",
        periodEnd: "2026-12-31",
      },
    });
    assert.equal(setRes.status, 200, JSON.stringify(setRes.data));
    createdSettlementIds.push(setRes.data.settlement.settlement_id);

    // Return request + Evidence Signed URL + REFUND decision
    const retForm = new FormData();
    retForm.append("orderId", orderId);
    retForm.append("reasonCode", "PRINT_DEFECT");
    retForm.append("reasonDetail", "Hình in bị lệch nhẹ góc phải khi nhận hàng");
    retForm.append("resolutionType", "REFUND");
    retForm.append(
      "evidences",
      new Blob([buildTestPng(600, 600, 300, "evidence")], { type: "image/png" }),
      "defect.png",
    );
    const retSub = await apiJson("POST", "/api/returns", {
      token: buyerToken,
      body: retForm,
    });
    assert.equal(retSub.status, 201, JSON.stringify(retSub.data));
    const returnRequestId = retSub.data.returnRequestId as string;

    const adminRets = await apiJson("GET", "/api/admin/returns", { token: ops.token });
    assert.equal(adminRets.status, 200);
    const retRow = adminRets.data.items.find((r: any) => r.return_request_id === returnRequestId);
    assert.ok(retRow && retRow.evidences?.length >= 1);

    const evSigned = await apiJson(
      "GET",
      `/api/admin/returns/evidence/${retRow.evidences[0].evidence_id}/signed-url`,
      { token: ops.token },
    );
    assert.equal(evSigned.status, 200, JSON.stringify(evSigned.data));
    assert.ok(String(evSigned.data.url).startsWith("http"));

    const decRes = await apiJson("POST", `/api/admin/returns/${returnRequestId}/decision`, {
      token: ops.token,
      body: {
        decision: "APPROVE",
        faultParty: "FACTORY",
        resolutionType: "REFUND",
        refundType: "FULL",
      },
    });
    assert.equal(decRes.status, 200, JSON.stringify(decRes.data));
  });
});
