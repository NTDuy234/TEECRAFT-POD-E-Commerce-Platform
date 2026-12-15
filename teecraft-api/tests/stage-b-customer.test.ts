import assert from "node:assert/strict";
import http from "node:http";
import { after, before, describe, test } from "node:test";
import zlib from "node:zlib";
import { createApp } from "../src/app.js";
import { pool, query } from "../src/infra/db.js";
import { redis } from "../src/infra/redis.js";

const MAILPIT_API = "http://127.0.0.1:8025";

let apiBase = "";
let apiServer: http.Server | null = null;
let container: ReturnType<typeof createApp>;

const createdUserIds: string[] = [];
const createdOrderIds: string[] = [];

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

function makeTinyPng(): Buffer {
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, "ascii");
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0);
  ihdr.writeUInt32BE(2, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = chunk("IDAT", zlib.deflateSync(Buffer.from([0, 255, 0, 0, 255, 0, 0, 255, 0, 0, 255, 0, 0, 0, 0, 255, 255])));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    idat,
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function fetchOtpFromMailpit(recipientEmail: string, subjectFragment: string): Promise<string> {
  for (let attempt = 0; attempt < 25; attempt++) {
    const mpList = (await fetch(`${MAILPIT_API}/api/v1/messages?limit=20`).then((r) =>
      r.json(),
    )) as { messages: Array<{ ID: string; Subject?: string; To?: Array<{ Address?: string }> }> };
    const found = mpList.messages.find(
      (m) =>
        String(m.Subject || "").includes(subjectFragment) &&
        (m.To || []).some((to) => String(to.Address || "").toLowerCase() === recipientEmail.toLowerCase()),
    );
    if (found) {
      const msg = (await fetch(`${MAILPIT_API}/api/v1/message/${found.ID}`).then((r) =>
        r.json(),
      )) as { Text?: string };
      const m = String(msg.Text || "").match(/của bạn là:\s*(\d{6})/);
      if (m) return m[1];
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for OTP email (${subjectFragment}) for ${recipientEmail}`);
}

describe("TeeCraft Stage B Customer Storefront Experience", () => {
  before(async () => {
    container = createApp();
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
    // Cleanup temporary test rows
    for (const orderId of createdOrderIds) {
      await query(`DELETE FROM return_evidences WHERE return_request_id IN (SELECT return_request_id FROM return_requests WHERE order_id = $1)`, [orderId]).catch(() => {});
      await query(`DELETE FROM return_requests WHERE order_id = $1`, [orderId]).catch(() => {});
      await query(`DELETE FROM shipments WHERE order_id = $1`, [orderId]).catch(() => {});
      await query(`DELETE FROM order_items WHERE order_id = $1`, [orderId]).catch(() => {});
      await query(`DELETE FROM orders WHERE order_id = $1`, [orderId]).catch(() => {});
    }
    for (const uid of createdUserIds) {
      await query(`DELETE FROM auth_otp_tokens WHERE user_id = $1`, [uid]).catch(() => {});
      await query(`DELETE FROM product_reviews WHERE user_id = $1`, [uid]).catch(() => {});
      await query(`DELETE FROM wishlists WHERE user_id = $1`, [uid]).catch(() => {});
      await query(`DELETE FROM addresses WHERE user_id = $1`, [uid]).catch(() => {});
      await query(`DELETE FROM users WHERE user_id = $1`, [uid]).catch(() => {});
    }

    await container.p3Service.stopWorker();
    if (apiServer) {
      apiServer.closeAllConnections?.();
      await new Promise<void>((resolve) => apiServer!.close(() => resolve()));
    }
    await pool.end();
    redis.disconnect();
  });

  test("B1. Profile update, change password, email verify OTP & forgot/reset password OTP", async () => {
    const email = `stageb.${Date.now()}@test.teecraft.vn`;
    const reg = await apiJson("POST", "/api/auth/register", {
      body: {
        email,
        phone: "0909123456",
        fullName: "Nguyễn Văn Thử",
        password: "Password123!",
        consentNd13: true,
        roleCode: "CUSTOMER",
      },
    });
    assert.equal(reg.status, 201, JSON.stringify(reg.data));
    let token = reg.data.token as string;
    const userId = reg.data.user.userId as string;
    createdUserIds.push(userId);
    assert.equal(reg.data.user.emailVerifiedAt, null);

    // 1. Update Profile
    const profRes = await apiJson("PATCH", "/api/auth/profile", {
      token,
      body: { fullName: "Nguyễn Tuấn Thử", phone: "0912999888" },
    });
    assert.equal(profRes.status, 200, JSON.stringify(profRes.data));
    assert.equal(profRes.data.user.fullName, "Nguyễn Tuấn Thử");
    assert.equal(profRes.data.user.phone, "0912999888");
    token = profRes.data.token;

    // 2. Change Password
    const chgRes = await apiJson("POST", "/api/auth/change-password", {
      token,
      body: { currentPassword: "Password123!", newPassword: "NewPass456!" },
    });
    assert.equal(chgRes.status, 200, JSON.stringify(chgRes.data));
    assert.equal(chgRes.data.updated, true);

    const oldLogin = await apiJson("POST", "/api/auth/login", {
      body: { email, password: "Password123!" },
    });
    assert.equal(oldLogin.status, 401);

    // 3. Verify Email OTP via Mailpit
    const sendVerify = await apiJson("POST", "/api/auth/send-verify-email", { token });
    assert.equal(sendVerify.status, 200, JSON.stringify(sendVerify.data));
    assert.equal(sendVerify.data.sent, true);

    const verifyOtp = await fetchOtpFromMailpit(email, "xác minh địa chỉ email");
    const confirmVerify = await apiJson("POST", "/api/auth/verify-email", {
      token,
      body: { otp: verifyOtp },
    });
    assert.equal(confirmVerify.status, 200, JSON.stringify(confirmVerify.data));
    assert.equal(confirmVerify.data.verified, true);
    assert.ok(confirmVerify.data.emailVerifiedAt);

    const meRes = await apiJson("GET", "/api/auth/me", { token });
    assert.equal(meRes.status, 200);
    assert.ok(meRes.data.user.emailVerifiedAt);

    // 4. Forgot & Reset Password OTP via Mailpit
    const forgotRes = await apiJson("POST", "/api/auth/forgot-password", {
      body: { email },
    });
    assert.equal(forgotRes.status, 200, JSON.stringify(forgotRes.data));
    const resetOtp = await fetchOtpFromMailpit(email, "đặt lại mật khẩu");

    const resetRes = await apiJson("POST", "/api/auth/reset-password", {
      body: { email, otp: resetOtp, newPassword: "ResetPass789!" },
    });
    assert.equal(resetRes.status, 200, JSON.stringify(resetRes.data));
    assert.equal(resetRes.data.reset, true);

    const finalLogin = await apiJson("POST", "/api/auth/login", {
      body: { email, password: "ResetPass789!" },
    });
    assert.equal(finalLogin.status, 200, JSON.stringify(finalLogin.data));
  });

  test("B2. 63-Province Address update & delete CRUD", async () => {
    const email = `stageb.addr.${Date.now()}@test.teecraft.vn`;
    const reg = await apiJson("POST", "/api/auth/register", {
      body: {
        email,
        fullName: "Trần Địa Chỉ",
        password: "Password123!",
        consentNd13: true,
      },
    });
    assert.equal(reg.status, 201);
    const token = reg.data.token as string;
    createdUserIds.push(reg.data.user.userId);

    const created = await apiJson("POST", "/api/addresses", {
      token,
      body: {
        recipientName: "Trần Văn A",
        phone: "0905112233",
        streetAddress: "12 Trần Phú",
        ward: "Phường Lộc Thọ",
        district: "TP. Nha Trang",
        province: "Khánh Hòa",
        isDefault: true,
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const addressId = created.data.address_id as string;

    const updated = await apiJson("PUT", `/api/addresses/${addressId}`, {
      token,
      body: {
        recipientName: "Trần Văn B",
        phone: "0905998877",
        streetAddress: "88 Hùng Vương",
        ward: "Phường 10",
        district: "TP. Đà Lạt",
        province: "Lâm Đồng",
        isDefault: true,
      },
    });
    assert.equal(updated.status, 200, JSON.stringify(updated.data));
    assert.equal(updated.data.province, "Lâm Đồng");
    assert.equal(updated.data.ward, "Phường 10");

    const del = await apiJson("DELETE", `/api/addresses/${addressId}`, { token });
    assert.equal(del.status, 200, JSON.stringify(del.data));
    assert.equal(del.data.deleted, true);

    const list = await apiJson("GET", "/api/addresses", { token });
    assert.equal(list.status, 200);
    assert.equal(list.data.items.length, 0);
  });

  test("B3. Live 520+ catalog filtering, product reviews upsert & wishlist toggle", async () => {
    const cat = await apiJson("GET", "/api/shop/products?page=1&pageSize=12&sort=popular");
    assert.equal(cat.status, 200, JSON.stringify(cat.data));
    assert.ok(cat.data.total >= 500, `Expected >= 500 published products, got ${cat.data.total}`);
    assert.equal(cat.data.items.length, 12);

    const firstProd = cat.data.items[0];
    assert.ok(firstProd.product_id);
    assert.ok("rating_avg" in firstProd);
    assert.ok("review_count" in firstProd);
    assert.ok("sold_count" in firstProd);

    const garmentFiltered = await apiJson(
      "GET",
      "/api/shop/products?garment=crew-tee&sort=low&page=1&pageSize=6",
    );
    assert.equal(garmentFiltered.status, 200);
    assert.ok(garmentFiltered.data.items.length > 0);
    if (garmentFiltered.data.items.length >= 2) {
      assert.ok(
        Number(garmentFiltered.data.items[0].base_price) <=
          Number(garmentFiltered.data.items[1].base_price),
      );
    }

    const detail = await apiJson("GET", `/api/shop/products/${firstProd.product_id}`);
    assert.equal(detail.status, 200);
    assert.ok(Array.isArray(detail.data.variants));
    assert.ok(Array.isArray(detail.data.reviews));

    const email = `stageb.rev.${Date.now()}@test.teecraft.vn`;
    const reg = await apiJson("POST", "/api/auth/register", {
      body: {
        email,
        fullName: "Lê Đánh Giá",
        password: "Password123!",
        consentNd13: true,
      },
    });
    assert.equal(reg.status, 201);
    const token = reg.data.token as string;
    createdUserIds.push(reg.data.user.userId);

    // Wishlist toggle ON then OFF
    const wishOn = await apiJson("POST", "/api/wishlist/toggle", {
      token,
      body: { productId: firstProd.product_id },
    });
    assert.equal(wishOn.status, 200);
    assert.equal(wishOn.data.liked, true);
    assert.ok(wishOn.data.productIds.includes(firstProd.product_id));

    const wishList = await apiJson("GET", "/api/wishlist", { token });
    assert.equal(wishList.status, 200);
    assert.ok(wishList.data.productIds.includes(firstProd.product_id));

    const wishOff = await apiJson("POST", "/api/wishlist/toggle", {
      token,
      body: { productId: firstProd.product_id },
    });
    assert.equal(wishOff.status, 200);
    assert.equal(wishOff.data.liked, false);

    // Submit review
    const revRes = await apiJson("POST", `/api/shop/products/${firstProd.product_id}/reviews`, {
      token,
      body: { rating: 5, comment: "Áo vải cotton compact mịn đẹp, hình in sắc nét." },
    });
    assert.equal(revRes.status, 201, JSON.stringify(revRes.data));
    assert.ok(revRes.data.reviewCount >= 1);
    assert.equal(revRes.data.review.verified_purchase, false);
  });

  test("B4. Return multipart evidence upload (MinIO) & item_summary in list", async () => {
    const email = `stageb.ret.${Date.now()}@test.teecraft.vn`;
    const reg = await apiJson("POST", "/api/auth/register", {
      body: {
        email,
        fullName: "Phạm Đổi Trả",
        password: "Password123!",
        consentNd13: true,
      },
    });
    assert.equal(reg.status, 201);
    const token = reg.data.token as string;
    const userId = reg.data.user.userId as string;
    createdUserIds.push(userId);

    // Create a clean Completed order + item + delivered shipment directly in DB for deterministic Stage B return test
    const varRes = await query<{
      variant_id: string;
      product_id: string;
      design_version_id: string;
      title: string;
      sku: string;
      size: string;
      color: string;
    }>(
      `SELECT pv.variant_id, pv.product_id, p.design_version_id, p.title, pv.sku, pv.size, pv.color
       FROM product_variants pv
       JOIN products p ON p.product_id = pv.product_id
       WHERE p.status = 'Published' AND pv.is_available = TRUE
       LIMIT 1`,
    );
    const v = varRes.rows[0];
    assert.ok(v, "Need at least one published product variant");

    const insOrder = await query<{ order_id: string }>(
      `INSERT INTO orders (
         user_id, order_code, shipping_address_ref, shipping_address_snapshot,
         policy_version, policy_accepted_at, subtotal, shipping_fee, total_amount, status
       ) VALUES (
         $1, $2, 'addr-stageb',
         '{"recipient":"Phạm Đổi Trả","phone":"0901234567","address":"10 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh"}'::jsonb,
         'POD-7D-2026', NOW() - interval '2 days', 299000, 0, 299000, 'Completed'
       ) RETURNING order_id`,
      [userId, `TC-STAGEB-${Date.now()}`],
    );
    const orderId = insOrder.rows[0].order_id;
    createdOrderIds.push(orderId);

    await query(
      `INSERT INTO order_items (
         order_id, variant_id, design_version_id, title_snapshot, sku_snapshot,
         size_snapshot, color_snapshot, unit_price, quantity
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 299000, 1)`,
      [orderId, v.variant_id, v.design_version_id, v.title, v.sku, v.size, v.color],
    );

    const fd = new FormData();
    fd.append("orderId", orderId);
    fd.append("reasonCode", "PRINT_DEFECT");
    fd.append("reasonDetail", "Hình in bị lệch khung 3cm ở mặt trước áo.");
    fd.append("resolutionType", "REPRINT");
    fd.append("evidences", new Blob([makeTinyPng()], { type: "image/png" }), "defect-proof.png");

    const createRet = await apiJson("POST", "/api/returns", {
      token,
      body: fd,
    });
    assert.equal(createRet.status, 201, JSON.stringify(createRet.data));
    assert.equal(createRet.data.evidenceCount, 1);

    const listRet = await apiJson("GET", "/api/returns", { token });
    assert.equal(listRet.status, 200, JSON.stringify(listRet.data));
    assert.equal(listRet.data.items.length, 1);
    const item = listRet.data.items[0];
    assert.ok(item.item_summary && item.item_summary.includes(v.title), `Expected item_summary with ${v.title}, got ${item.item_summary}`);
    assert.equal(item.evidences.length, 1);
    assert.equal(item.evidences[0].media_type, "IMAGE");
  });
});
