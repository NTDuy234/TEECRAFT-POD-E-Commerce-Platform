import crypto from "node:crypto";
import { env } from "../../config/env.js";
import { query, withTransaction } from "../../infra/db.js";
import {
  generateOtp6,
  hashPassword,
  maskEmail,
  safeCompareHex,
  sha256Hex,
  signJwt,
  verifyPassword,
  type JwtUserPayload,
} from "../../infra/crypto.js";
import { checkMailTransport, sendMail } from "../../infra/mail.js";
import { eventBus } from "../../shared/event-bus.js";
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  UnprocessableError,
} from "../../shared/errors.js";
import type {
  ICatalogSyncPort,
  IOrderAfterSalesPort,
  IOrderProductionStatusPort,
  IPaymentRefundPort,
} from "../../shared/ports.js";
import {
  ALL_STANDARD_COLORS,
  ALL_STANDARD_SIZES,
  buildCanonicalBlankStyle,
  computeCustomizationDelta,
  computeDynamicShippingFee,
  normalizeFabricKey,
  normalizeGarmentKey,
  normalizeGenderFit,
  normalizePrintSide,
  SIZE_PRICE_DELTAS,
} from "./garment-pricing.js";
import {
  computeIpnSignature,
  extractOrderCodeFromBankContent,
  getPaymentGateway,
} from "./payment-gateways.js";

export class P2StorefrontService
  implements
    ICatalogSyncPort,
    IOrderProductionStatusPort,
    IOrderAfterSalesPort,
    IPaymentRefundPort
{
  // ---- ICatalogSyncPort (P1 -> P2) ----
  async publishDesignToCatalog(input: {
    designId: string;
    versionId: string;
    mockupId: string;
    blankProductId: string;
    title: string;
    basePrice: number;
    publishedAt: string;
  }): Promise<void> {
    await withTransaction(async (client) => {
      const prodRes = await client.query<{ product_id: string }>(
        `INSERT INTO products (
           design_id, design_version_id, mockup_id, blank_product_id,
           title, base_price, status, published_at
         ) VALUES ($1, $2, $3, $4, $5, $6, 'Published', $7)
         ON CONFLICT (design_id) DO UPDATE SET
           design_version_id = EXCLUDED.design_version_id,
           mockup_id = EXCLUDED.mockup_id,
           blank_product_id = EXCLUDED.blank_product_id,
           title = EXCLUDED.title,
           base_price = EXCLUDED.base_price,
           status = 'Published',
           updated_at = NOW()
         RETURNING product_id`,
        [
          input.designId,
          input.versionId,
          input.mockupId,
          input.blankProductId,
          input.title,
          input.basePrice,
          input.publishedAt,
        ],
      );
      const productId = prodRes.rows[0].product_id;

      const existingVars = await client.query(
        `SELECT 1 FROM product_variants WHERE product_id = $1 LIMIT 1`,
        [productId],
      );
      if (existingVars.rows.length === 0) {
        const shortId = productId.replace(/-/g, "").slice(0, 6).toUpperCase();
        const colorCodeMap: Record<string, string> = {
          "Đen Classic": "BLK",
          "Xanh Navy": "NVY",
          "Trắng Tinh": "WHT",
          "Xám Heather": "GRY",
          "Xanh Rừng": "GRN",
        };
        for (const color of ALL_STANDARD_COLORS) {
          for (const size of ALL_STANDARD_SIZES) {
            const sku = `TC-${shortId}-${colorCodeMap[color] || "CLR"}-${size}`;
            const delta = SIZE_PRICE_DELTAS[size] ?? 0;
            await client.query(
              `INSERT INTO product_variants (product_id, blank_product_id, sku, size, color, price_delta, stock, is_available)
               VALUES ($1, $2, $3, $4, $5, $6, 100, TRUE)
               ON CONFLICT (product_id, size, color) DO NOTHING`,
              [productId, input.blankProductId, sku, size, color, delta],
            );
          }
        }
      }
    });
  }

  async takedownCatalogProduct(designId: string): Promise<void> {
    await query(
      `UPDATE products SET status = 'TakenDown', updated_at = NOW() WHERE design_id = $1`,
      [designId],
    );
  }

  // ---- IOrderProductionStatusPort (P3 -> P2) ----
  async syncProductionStatus(
    orderId: string,
    nextStatus: "InProduction" | "Packed",
  ): Promise<void> {
    await query(
      `UPDATE orders SET status = $2, updated_at = NOW()
       WHERE order_id = $1 AND status NOT IN ('Canceled', 'Refunded')`,
      [orderId, nextStatus],
    );
  }

  async markOrderCanceledByRevoke(orderId: string): Promise<void> {
    await withTransaction(async (client) => {
      const upd = await client.query<{ order_id: string }>(
        `UPDATE orders SET status = 'Canceled', updated_at = NOW()
         WHERE order_id = $1 AND status NOT IN ('Canceled', 'Refunded')
         RETURNING order_id`,
        [orderId],
      );
      if ((upd.rowCount ?? 0) > 0) {
        await client.query(
          `UPDATE product_variants pv
           SET stock = pv.stock + oi.qty_sum
           FROM (
             SELECT variant_id, SUM(quantity)::int AS qty_sum
             FROM order_items
             WHERE order_id = $1 AND variant_id IS NOT NULL
             GROUP BY variant_id
           ) oi
           WHERE pv.variant_id = oi.variant_id`,
          [orderId],
        );
      }
    });
  }

  // ---- IOrderAfterSalesPort (P4 -> P2) ----
  async syncAfterSalesStatus(
    orderId: string,
    nextStatus: "Shipping" | "Completed" | "Refunded",
  ): Promise<void> {
    await query(
      `UPDATE orders SET status = $2, updated_at = NOW() WHERE order_id = $1`,
      [orderId, nextStatus],
    );
  }

  // ---- IPaymentRefundPort (P4 -> P2) ----
  async executeRefund(input: {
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
  }) {
    return withTransaction(async (client) => {
      const existingByKey = await client.query<{
        refund_id: string;
        status: "Processing" | "Succeeded" | "Failed";
        gateway_refund_txn_id: string | null;
      }>(
        `SELECT refund_id, status, gateway_refund_txn_id FROM refunds WHERE idempotency_key = $1`,
        [input.idempotencyKey],
      );
      if (existingByKey.rows[0] && existingByKey.rows[0].status === "Succeeded") {
        const payRow = await client.query<{ status: string }>(
          `SELECT status FROM payments WHERE payment_id = $1`,
          [input.paymentId],
        );
        return {
          refundId: existingByKey.rows[0].refund_id,
          status: existingByKey.rows[0].status,
          gatewayRefundTxnId: existingByKey.rows[0].gateway_refund_txn_id,
          fullOrderRefunded: payRow.rows[0]?.status === "Refunded",
        };
      }

      const payRes = await client.query<{
        payment_id: string;
        gateway: string;
        gateway_txn_id: string | null;
        amount: string;
        status: string;
      }>(
        `SELECT payment_id, gateway, gateway_txn_id, amount, status
         FROM payments WHERE payment_id = $1 FOR UPDATE`,
        [input.paymentId],
      );
      const payment = payRes.rows[0];
      if (!payment) throw new NotFoundError("PAYMENT_NOT_FOUND", "Không tìm thấy giao dịch thanh toán.");

      const gwCode = payment.gateway === "MOCK_SANDBOX" ? "VNPAY" : payment.gateway;
      const gateway = getPaymentGateway(gwCode);
      const gwResult = await gateway.refundTransaction({
        gatewayTxnId: payment.gateway_txn_id || payment.payment_id,
        amount: input.amount,
        idempotencyKey: input.idempotencyKey,
        refundType: input.refundType,
      });

      let refundId: string;
      const nextRefundStatus = gwResult.ok ? "Succeeded" : "Failed";
      if (existingByKey.rows[0]) {
        refundId = existingByKey.rows[0].refund_id;
        await client.query(
          `UPDATE refunds
           SET status = $2, gateway_refund_txn_id = $3, gateway_response = $4,
               failure_reason = $5, retry_count = retry_count + 1,
               completed_at = COALESCE($6::timestamptz, completed_at),
               updated_at = NOW()
           WHERE refund_id = $1`,
          [
            refundId,
            nextRefundStatus,
            gwResult.gatewayRefundTxnId || null,
            JSON.stringify(gwResult.raw),
            gwResult.error || null,
            gwResult.ok ? new Date().toISOString() : null,
          ],
        );
      } else {
        const insRef = await client.query<{ refund_id: string }>(
          `INSERT INTO refunds (
             return_request_id, order_id, payment_id, refund_source, gateway,
             idempotency_key, refund_type, amount, status, gateway_refund_txn_id,
             gateway_response, failure_reason, processed_by, completed_at
           ) VALUES (
             $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::timestamptz
           )
           RETURNING refund_id`,
          [
            input.returnRequestId,
            input.orderId,
            input.paymentId,
            input.refundSource,
            gwCode,
            input.idempotencyKey,
            input.refundType,
            input.amount,
            nextRefundStatus,
            gwResult.gatewayRefundTxnId || null,
            JSON.stringify(gwResult.raw),
            gwResult.error || null,
            input.processedByUserId || null,
            gwResult.ok ? new Date().toISOString() : null,
          ],
        );
        refundId = insRef.rows[0].refund_id;
      }

      let fullOrderRefunded = false;
      if (gwResult.ok) {
        const sumRes = await client.query<{ refunded_sum: string }>(
          `SELECT COALESCE(SUM(amount), 0) AS refunded_sum
           FROM refunds WHERE payment_id = $1 AND status = 'Succeeded'`,
          [input.paymentId],
        );
        const totalRefunded = Number(sumRes.rows[0]?.refunded_sum || 0);
        if (totalRefunded >= Number(payment.amount)) {
          fullOrderRefunded = true;
          await client.query(
            `UPDATE payments SET status = 'Refunded', refunded_at = NOW(), updated_at = NOW() WHERE payment_id = $1`,
            [input.paymentId],
          );
          await client.query(
            `UPDATE orders SET status = 'Refunded', updated_at = NOW() WHERE order_id = $1 AND status <> 'Canceled'`,
            [input.orderId],
          );
        }
      }

      return {
        refundId,
        status: nextRefundStatus as "Succeeded" | "Failed",
        gatewayRefundTxnId: gwResult.gatewayRefundTxnId || null,
        fullOrderRefunded,
      };
    });
  }

  // ---- Auth & Addresses (UC-C01) ----
  async register(input: {
    email: string;
    phone?: string;
    fullName: string;
    password: string;
    consentNd13: boolean;
    roleCode?: "CUSTOMER" | "DESIGNER";
  }) {
    if (!input.consentNd13) {
      throw new UnprocessableError(
        "MISSING_ND13_CONSENT",
        "Bạn cần đồng ý chính sách xử lý dữ liệu cá nhân theo NĐ 13/2023/NĐ-CP.",
      );
    }
    const existing = await query(`SELECT 1 FROM users WHERE email = $1`, [input.email.toLowerCase()]);
    if (existing.rows.length > 0) {
      throw new ConflictError("EMAIL_EXISTS", "Email này đã được đăng ký tài khoản.");
    }
    const targetRole = input.roleCode === "DESIGNER" ? "DESIGNER" : "CUSTOMER";
    const roleRes = await query<{ role_id: string }>(`SELECT role_id FROM roles WHERE code = $1`, [
      targetRole,
    ]);
    if (!roleRes.rows[0]) throw new NotFoundError("ROLE_NOT_FOUND", "Không tìm thấy vai trò.");

    const ins = await query<{ user_id: string; email: string; phone: string | null; full_name: string }>(
      `INSERT INTO users (role_id, email, phone, full_name, password_hash, consent_nd13_at, status)
       VALUES ($1, $2, $3, $4, $5, NOW(), 'ACTIVE')
       RETURNING user_id, email, phone, full_name`,
      [
        roleRes.rows[0].role_id,
        input.email.toLowerCase(),
        input.phone || null,
        input.fullName,
        hashPassword(input.password),
      ],
    );
    const user = ins.rows[0];
    const jwtPayload: JwtUserPayload = {
      userId: user.user_id,
      email: user.email,
      fullName: user.full_name,
      role: targetRole,
    };
    return {
      token: signJwt(jwtPayload),
      user: { ...jwtPayload, phone: user.phone || "", emailVerifiedAt: null },
    };
  }

  async login(email: string, password: string) {
    const res = await query<{
      user_id: string;
      email: string;
      phone: string | null;
      full_name: string;
      password_hash: string;
      email_verified_at: string | null;
      status: string;
      role_code: JwtUserPayload["role"];
    }>(
      `SELECT u.user_id, u.email, u.phone, u.full_name, u.password_hash, u.email_verified_at, u.status, r.code AS role_code
       FROM users u
       JOIN roles r ON r.role_id = u.role_id
       WHERE LOWER(u.email) = LOWER($1)`,
      [email.trim()],
    );
    const row = res.rows[0];
    if (!row || !verifyPassword(password, row.password_hash)) {
      throw new UnauthorizedError("INVALID_CREDENTIALS", "Email hoặc mật khẩu chưa chính xác.");
    }
    if (row.status !== "ACTIVE") {
      throw new ForbiddenError("ACCOUNT_LOCKED", "Tài khoản hiện đang bị khóa.");
    }
    const jwtPayload: JwtUserPayload = {
      userId: row.user_id,
      email: row.email,
      fullName: row.full_name,
      role: row.role_code,
    };
    return {
      token: signJwt(jwtPayload),
      user: { ...jwtPayload, phone: row.phone || "", emailVerifiedAt: row.email_verified_at },
    };
  }

  async getAuthProfile(userId: string) {
    const res = await query<{
      user_id: string;
      email: string;
      phone: string | null;
      full_name: string;
      email_verified_at: string | null;
      role_code: JwtUserPayload["role"];
    }>(
      `SELECT u.user_id, u.email, u.phone, u.full_name, u.email_verified_at, r.code AS role_code
       FROM users u
       JOIN roles r ON r.role_id = u.role_id
       WHERE u.user_id = $1`,
      [userId],
    );
    const row = res.rows[0];
    if (!row) throw new NotFoundError("USER_NOT_FOUND", "Không tìm thấy người dùng.");
    return {
      userId: row.user_id,
      email: row.email,
      fullName: row.full_name,
      role: row.role_code,
      phone: row.phone || "",
      emailVerifiedAt: row.email_verified_at,
    };
  }

  async updateProfile(userId: string, input: { fullName: string; phone?: string }) {
    const upd = await query<{
      user_id: string;
      email: string;
      phone: string | null;
      full_name: string;
      email_verified_at: string | null;
    }>(
      `UPDATE users
       SET full_name = $2,
           phone = COALESCE($3, phone),
           updated_at = NOW()
       WHERE user_id = $1
       RETURNING user_id, email, phone, full_name, email_verified_at`,
      [userId, input.fullName.trim(), input.phone !== undefined ? input.phone.trim() || null : null],
    );
    const row = upd.rows[0];
    if (!row) throw new NotFoundError("USER_NOT_FOUND", "Không tìm thấy tài khoản.");
    const roleRes = await query<{ code: JwtUserPayload["role"] }>(
      `SELECT r.code FROM users u JOIN roles r ON r.role_id = u.role_id WHERE u.user_id = $1`,
      [userId],
    );
    const jwtPayload: JwtUserPayload = {
      userId: row.user_id,
      email: row.email,
      fullName: row.full_name,
      role: roleRes.rows[0]?.code || "CUSTOMER",
    };
    return {
      token: signJwt(jwtPayload),
      user: { ...jwtPayload, phone: row.phone || "", emailVerifiedAt: row.email_verified_at },
    };
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const res = await query<{ password_hash: string }>(
      `SELECT password_hash FROM users WHERE user_id = $1`,
      [userId],
    );
    const row = res.rows[0];
    if (!row) throw new NotFoundError("USER_NOT_FOUND", "Không tìm thấy tài khoản.");
    if (!verifyPassword(currentPassword, row.password_hash)) {
      throw new UnauthorizedError("INVALID_PASSWORD", "Mật khẩu hiện tại không chính xác.");
    }
    await query(
      `UPDATE users SET password_hash = $2, updated_at = NOW() WHERE user_id = $1`,
      [userId, hashPassword(newPassword)],
    );
    return { updated: true };
  }

  async sendEmailVerificationOtp(userId: string) {
    const userRes = await query<{ user_id: string; email: string; full_name: string; email_verified_at: string | null }>(
      `SELECT user_id, email, full_name, email_verified_at FROM users WHERE user_id = $1`,
      [userId],
    );
    const user = userRes.rows[0];
    if (!user) throw new NotFoundError("USER_NOT_FOUND", "Không tìm thấy tài khoản.");
    if (user.email_verified_at) {
      return { alreadyVerified: true, maskedEmail: maskEmail(user.email) };
    }
    const otp = generateOtp6();
    await query(
      `INSERT INTO auth_otp_tokens (user_id, email, purpose, otp_hash, expires_at)
       VALUES ($1, $2, 'EMAIL_VERIFY', $3, NOW() + interval '5 minutes')`,
      [user.user_id, user.email, sha256Hex(otp)],
    );
    await sendMail({
      to: user.email,
      subject: "[TeeCraft] Mã OTP xác minh địa chỉ email",
      text: `Xin chào ${user.full_name},\n\nMã OTP xác minh email TeeCraft của bạn là: ${otp}\nMã có hiệu lực trong 5 phút.`,
    });
    return { sent: true, maskedEmail: maskEmail(user.email), expiresInSeconds: 300 };
  }

  async verifyEmailOtp(userId: string, otp: string) {
    const tokRes = await query<{
      token_id: string;
      otp_hash: string;
      expires_at: string;
      failed_attempts: number;
      used_at: string | null;
    }>(
      `SELECT token_id, otp_hash, expires_at, failed_attempts, used_at
       FROM auth_otp_tokens
       WHERE user_id = $1 AND purpose = 'EMAIL_VERIFY'
       ORDER BY created_at DESC LIMIT 1`,
      [userId],
    );
    const tok = tokRes.rows[0];
    if (!tok || tok.used_at || new Date(tok.expires_at).getTime() < Date.now()) {
      throw new BadRequestError("OTP_EXPIRED", "Mã OTP đã hết hạn hoặc chưa được yêu cầu.");
    }
    if (tok.failed_attempts >= 5) {
      throw new ForbiddenError("OTP_MAX_ATTEMPTS", "Bạn đã nhập sai OTP quá 5 lần, vui lòng gửi lại mã mới.");
    }
    if (sha256Hex(otp.trim()) !== tok.otp_hash) {
      await query(`UPDATE auth_otp_tokens SET failed_attempts = failed_attempts + 1 WHERE token_id = $1`, [
        tok.token_id,
      ]);
      throw new UnauthorizedError("INVALID_OTP", "Mã OTP xác minh không chính xác.");
    }
    const verifiedAt = new Date().toISOString();
    await withTransaction(async (client) => {
      await client.query(`UPDATE auth_otp_tokens SET used_at = NOW() WHERE token_id = $1`, [tok.token_id]);
      await client.query(`UPDATE users SET email_verified_at = NOW(), updated_at = NOW() WHERE user_id = $1`, [
        userId,
      ]);
    });
    return { verified: true, emailVerifiedAt: verifiedAt };
  }

  async requestPasswordResetOtp(email: string) {
    const cleanEmail = email.trim().toLowerCase();
    const unavailable = new AppError(503, "OTP_MAIL_UNAVAILABLE",
      "Dịch vụ gửi mã OTP đang gặp sự cố. Vui lòng thử lại sau.");
    const userRes = await query<{ user_id: string; email: string; full_name: string; status: string }>(
      `SELECT user_id, email, full_name, status FROM users WHERE LOWER(email) = $1 LIMIT 1`,
      [cleanEmail],
    );
    const user = userRes.rows[0];
    if (user && user.status === "ACTIVE") {
      const otp = generateOtp6();
      const token = await query<{ token_id: string }>(
        `INSERT INTO auth_otp_tokens (user_id, email, purpose, otp_hash, expires_at)
         VALUES ($1, $2, 'PASSWORD_RESET', $3, NOW() + interval '5 minutes') RETURNING token_id`,
        [user.user_id, user.email, sha256Hex(otp)],
      );
      const result = await sendMail({
        to: user.email,
        subject: "[TeeCraft] Mã OTP đặt lại mật khẩu",
        text: `Xin chào ${user.full_name},\n\nMã OTP khôi phục mật khẩu TeeCraft của bạn là: ${otp}\nMã có hiệu lực trong 5 phút.`,
      });
      if (!result.delivered) {
        await query("DELETE FROM auth_otp_tokens WHERE token_id = $1", [token.rows[0].token_id]);
        throw unavailable;
      }
    } else if (!(await checkMailTransport())) {
      // Do not expose account existence during an SMTP outage.
      throw unavailable;
    }
    return {
      sent: true,
      maskedEmail: maskEmail(cleanEmail),
      expiresInSeconds: 300,
      message: env.localMailpit
        ? `Chế độ thử nghiệm: nếu tài khoản đang hoạt động, xem OTP tại http://localhost:${env.mailpitUiPort} (Mailpit). Thư không gửi đến hộp thư thật.`
        : "Nếu tài khoản đang hoạt động, hãy kiểm tra hộp thư và thư rác. Mã OTP có hiệu lực trong 5 phút.",
    };
  }

  async resetPasswordWithOtp(input: { email: string; otp: string; newPassword: string }) {
    const cleanEmail = input.email.trim().toLowerCase();
    const tokRes = await query<{
      token_id: string;
      user_id: string;
      otp_hash: string;
      expires_at: string;
      failed_attempts: number;
      used_at: string | null;
    }>(
      `SELECT token_id, user_id, otp_hash, expires_at, failed_attempts, used_at
       FROM auth_otp_tokens
       WHERE LOWER(email) = $1 AND purpose = 'PASSWORD_RESET'
       ORDER BY created_at DESC LIMIT 1`,
      [cleanEmail],
    );
    const tok = tokRes.rows[0];
    if (!tok || tok.used_at || new Date(tok.expires_at).getTime() < Date.now()) {
      throw new BadRequestError("OTP_EXPIRED", "Mã OTP khôi phục đã hết hạn hoặc chưa hợp lệ.");
    }
    if (tok.failed_attempts >= 5) {
      throw new ForbiddenError("OTP_MAX_ATTEMPTS", "Mã OTP đã bị khóa do nhập sai quá 5 lần. Hãy yêu cầu mã mới.");
    }
    if (sha256Hex(input.otp.trim()) !== tok.otp_hash) {
      await query(`UPDATE auth_otp_tokens SET failed_attempts = failed_attempts + 1 WHERE token_id = $1`, [
        tok.token_id,
      ]);
      throw new UnauthorizedError("INVALID_OTP", "Mã OTP không chính xác.");
    }

    await withTransaction(async (client) => {
      await client.query(`UPDATE auth_otp_tokens SET used_at = NOW() WHERE token_id = $1`, [tok.token_id]);
      await client.query(
        `UPDATE users SET password_hash = $2, updated_at = NOW() WHERE user_id = $1`,
        [tok.user_id, hashPassword(input.newPassword)],
      );
    });
    return { reset: true };
  }

  async listAddresses(userId: string) {
    const res = await query(
      `SELECT address_id, recipient_name, phone, street_address, ward, district, province, is_default
       FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC`,
      [userId],
    );
    return res.rows;
  }

  async addAddress(
    userId: string,
    input: {
      recipientName: string;
      phone: string;
      streetAddress: string;
      ward: string;
      district: string;
      province: string;
      isDefault?: boolean;
    },
  ) {
    return withTransaction(async (client) => {
      if (input.isDefault) {
        await client.query(`UPDATE addresses SET is_default = FALSE WHERE user_id = $1`, [userId]);
      }
      const ins = await client.query(
        `INSERT INTO addresses (user_id, recipient_name, phone, street_address, ward, district, province, is_default)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT ON CONSTRAINT uq_addresses_user_detail
         DO UPDATE SET ward = EXCLUDED.ward, district = EXCLUDED.district, is_default = EXCLUDED.is_default
         RETURNING *`,
        [
          userId,
          input.recipientName.trim(),
          input.phone.trim(),
          input.streetAddress.trim(),
          input.ward.trim() || "Phường 1",
          input.district.trim(),
          input.province.trim(),
          Boolean(input.isDefault),
        ],
      );
      return ins.rows[0];
    });
  }

  async updateAddress(
    userId: string,
    addressId: string,
    input: {
      recipientName: string;
      phone: string;
      streetAddress: string;
      ward: string;
      district: string;
      province: string;
      isDefault?: boolean;
    },
  ) {
    return withTransaction(async (client) => {
      if (input.isDefault) {
        await client.query(`UPDATE addresses SET is_default = FALSE WHERE user_id = $1`, [userId]);
      }
      const upd = await client.query(
        `UPDATE addresses
         SET recipient_name = $3,
             phone = $4,
             street_address = $5,
             ward = $6,
             district = $7,
             province = $8,
             is_default = COALESCE($9, is_default)
         WHERE address_id = $1 AND user_id = $2
         RETURNING *`,
        [
          addressId,
          userId,
          input.recipientName.trim(),
          input.phone.trim(),
          input.streetAddress.trim(),
          input.ward.trim() || "Phường 1",
          input.district.trim(),
          input.province.trim(),
          input.isDefault ?? null,
        ],
      );
      if (!upd.rows[0]) throw new NotFoundError("ADDRESS_NOT_FOUND", "Không tìm thấy địa chỉ.");
      return upd.rows[0];
    });
  }

  async deleteAddress(userId: string, addressId: string) {
    return withTransaction(async (client) => {
      const del = await client.query<{ is_default: boolean }>(
        `DELETE FROM addresses WHERE address_id = $1 AND user_id = $2 RETURNING is_default`,
        [addressId, userId],
      );
      if (!del.rows[0]) throw new NotFoundError("ADDRESS_NOT_FOUND", "Không tìm thấy địa chỉ.");
      if (del.rows[0].is_default) {
        await client.query(
          `UPDATE addresses
           SET is_default = TRUE
           WHERE address_id = (
             SELECT address_id FROM addresses WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1
           )`,
          [userId],
        );
      }
      return { deleted: true, addressId };
    });
  }

  async setDefaultAddress(userId: string, addressId: string) {
    return withTransaction(async (client) => {
      await client.query(`UPDATE addresses SET is_default = FALSE WHERE user_id = $1`, [userId]);
      const upd = await client.query(
        `UPDATE addresses SET is_default = TRUE WHERE address_id = $1 AND user_id = $2 RETURNING *`,
        [addressId, userId],
      );
      if (!upd.rows[0]) throw new NotFoundError("ADDRESS_NOT_FOUND", "Không tìm thấy địa chỉ.");
      return upd.rows[0];
    });
  }

  // ---- Catalog, Reviews & Wishlist (UC-C02, UC-C03, NFR-06) ----
  async listShopArtists() {
    const res = await query<{ name: string; count: number }>(
      `SELECT dp.display_name AS name, COUNT(p.product_id)::int AS count
       FROM products p
       JOIN designs d ON d.design_id = p.design_id
       JOIN designer_profiles dp ON dp.designer_profile_id = d.designer_id
       WHERE p.status = 'Published' AND d.status = 'Published'
       GROUP BY dp.display_name
       ORDER BY count DESC, dp.display_name ASC`,
    );
    return { items: res.rows };
  }

  async listShopProducts(filters: {
    search?: string;
    category?: string;
    artist?: string;
    color?: string;
    size?: string;
    garment?: string;
    minPrice?: number;
    maxPrice?: number;
    minRating?: number;
    colorTone?: string;
    placement?: string;
    fabric?: string;
    printTech?: string;
    bestseller?: boolean;
    sort?: string;
    page?: number;
    pageSize?: number;
  }) {
    const page = Math.max(1, filters.page || 1);
    const pageSize = Math.min(48, Math.max(1, filters.pageSize || 24));
    const offset = (page - 1) * pageSize;

    const params: unknown[] = [];
    const where: string[] = [`p.status = 'Published'`, `d.status = 'Published'`];

    if (filters.search?.trim()) {
      params.push(`%${filters.search.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(p.title) LIKE $${params.length} OR LOWER(dp.display_name) LIKE $${params.length} OR LOWER(c.name) LIKE $${params.length})`,
      );
    }
    if (filters.category && filters.category !== "Tất cả" && filters.category !== "Mới ra mắt") {
      params.push(filters.category);
      where.push(`(c.name = $${params.length} OR c.slug = $${params.length})`);
    }
    if (filters.artist && filters.artist !== "Tất cả") {
      params.push(filters.artist);
      where.push(`LOWER(dp.display_name) = LOWER($${params.length})`);
    }
    if (filters.color && filters.color !== "Tất cả") {
      params.push(filters.color);
      where.push(
        `EXISTS (SELECT 1 FROM mockups m2 WHERE m2.version_id = p.design_version_id AND m2.color = $${params.length})`,
      );
    }
    if (filters.size && filters.size !== "Tất cả") {
      params.push(filters.size);
      where.push(
        `EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = p.product_id AND pv.size = $${params.length} AND pv.is_available = TRUE AND pv.stock > 0)`,
      );
    }
    if (filters.garment && filters.garment !== "Tất cả phôi") {
      params.push(filters.garment);
      where.push(
        `(bp.garment_key = $${params.length} OR bp.name = $${params.length} OR (bp.garment_key = 'crew-tee' AND $${params.length} IN ('crew-tee', 'oversize-tee', 'long-sleeve', 'heavy-boxy')))`,
      );
    }
    if (typeof filters.minPrice === "number") {
      params.push(filters.minPrice);
      where.push(`p.base_price >= $${params.length}`);
    }
    if (typeof filters.maxPrice === "number") {
      params.push(filters.maxPrice);
      where.push(`p.base_price <= $${params.length}`);
    }
    if (typeof filters.minRating === "number" && Number.isFinite(filters.minRating) && filters.minRating > 0) {
      params.push(filters.minRating);
      where.push(
        `COALESCE((SELECT AVG(pr.rating) FROM product_reviews pr WHERE pr.product_id = p.product_id), 4.9) >= $${params.length}`,
      );
    }
    if (filters.colorTone === "dark") {
      where.push(
        `(EXISTS (SELECT 1 FROM mockups m2 WHERE m2.version_id = p.design_version_id AND m2.color IN ('Đen Classic', 'Xanh Navy', 'Xanh Rừng', 'Đen', 'Xanh Đen', 'Black', 'Navy')) OR EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = p.product_id AND pv.is_available = TRUE AND pv.stock > 0 AND pv.color IN ('Đen Classic', 'Xanh Navy', 'Xanh Rừng', 'Đen', 'Xanh Đen', 'Black', 'Navy')))`,
      );
    } else if (filters.colorTone === "light") {
      where.push(
        `(EXISTS (SELECT 1 FROM mockups m2 WHERE m2.version_id = p.design_version_id AND m2.color IN ('Trắng Tinh', 'Xám Heather', 'Kem', 'Be', 'Trắng', 'Xám', 'White', 'Gray')) OR EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = p.product_id AND pv.is_available = TRUE AND pv.stock > 0 AND pv.color IN ('Trắng Tinh', 'Xám Heather', 'Kem', 'Be', 'Trắng', 'Xám', 'White', 'Gray')))`,
      );
    } else if (filters.colorTone === "multi") {
      where.push(
        `(SELECT COUNT(DISTINCT m2.color) FROM mockups m2 WHERE m2.version_id = p.design_version_id AND m2.image_key LIKE 'https://%') >= 3`,
      );
    }
    if (filters.placement && filters.placement !== "Tất cả") {
      params.push(filters.placement);
      where.push(`EXISTS (SELECT 1 FROM mockups m2 WHERE m2.version_id = p.design_version_id AND UPPER(m2.placement) = UPPER($${params.length}))`);
    }
    if (filters.fabric && filters.fabric !== "Tất cả") {
      if (filters.fabric === "heavy-320") {
        where.push(`(bp.default_fabric = 'heavy-320' OR p.base_price >= 320000)`);
      } else if (filters.fabric === "basic-180") {
        where.push(`(bp.default_fabric = 'basic-180' OR p.base_price <= 319000)`);
      } else {
        params.push(filters.fabric);
        where.push(`bp.default_fabric = $${params.length}`);
      }
    }
    if (filters.printTech && filters.printTech !== "Tất cả") {
      if (filters.printTech.toUpperCase() === "DTG") {
        where.push(
          `EXISTS (SELECT 1 FROM mockups m2 WHERE m2.version_id = p.design_version_id AND m2.color IN ('Trắng Tinh', 'Xám Heather'))`,
        );
      } else if (filters.printTech.toUpperCase() === "DTF") {
        where.push(
          `EXISTS (SELECT 1 FROM mockups m2 WHERE m2.version_id = p.design_version_id AND m2.color IN ('Đen Classic', 'Xanh Navy', 'Xanh Rừng'))`,
        );
      }
    }
    if (filters.bestseller) {
      where.push(
        `COALESCE((SELECT SUM(oi.quantity) FROM order_items oi JOIN product_variants pv ON pv.variant_id = oi.variant_id JOIN orders o ON o.order_id = oi.order_id WHERE pv.product_id = p.product_id AND o.status NOT IN ('Canceled', 'Refunded')), 0) >= 20`,
      );
    }

    const whereSql = where.join(" AND ");
    const orderSql =
      filters.sort === "low"
        ? `p.base_price ASC`
        : filters.sort === "high"
          ? `p.base_price DESC`
          : filters.sort === "new"
            ? `p.published_at DESC`
            : filters.sort === "rating"
              ? `COALESCE(rstat.rating_avg, 4.9) DESC, COALESCE(rstat.review_count, 0) DESC, p.published_at DESC`
              : filters.sort === "az"
                ? `LOWER(p.title) ASC`
                : filters.sort === "za"
                  ? `LOWER(p.title) DESC`
                  : `CASE WHEN d.source_type = 'DESIGNER_UPLOAD' THEN 0 WHEN m.image_key LIKE 'public:%' THEN 1 ELSE 2 END ASC, COALESCE(sstat.sold_count, 0) DESC, COALESCE(rstat.rating_avg, 5.0) DESC, p.published_at DESC`;

    const countRes = await query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
       FROM products p
       JOIN designs d ON d.design_id = p.design_id
       JOIN designer_profiles dp ON dp.designer_profile_id = d.designer_id
       JOIN categories c ON c.category_id = d.category_id
       JOIN blank_products bp ON bp.blank_product_id = p.blank_product_id
       WHERE ${whereSql}`,
      params,
    );

    const listParams = [...params, pageSize, offset];
    const itemsRes = await query(
      `SELECT p.product_id, p.design_id, p.design_version_id, p.title, p.base_price, p.status, p.published_at,
              c.name AS category_name, c.slug AS category_slug,
              d.source_type, d.description, d.license, dp.display_name AS designer_name,
              m.image_key AS mockup_image_key, m.placement, m.color AS primary_color,
              CASE WHEN m.image_key LIKE 'public:%' THEN '/api/media/' || SUBSTRING(m.image_key FROM 8) ELSE NULL END AS public_image_url,
              bp.name AS blank_name, bp.garment_key, bp.available_colors_json,
              COALESCE(rstat.rating_avg, 4.9)::text AS rating_avg,
              COALESCE(rstat.review_count, 0) AS review_count,
              COALESCE(sstat.sold_count, 0) AS sold_count,
              COALESCE(
                (SELECT ARRAY_AGG(DISTINCT m2.color ORDER BY m2.color)
                 FROM mockups m2
                 WHERE m2.version_id = p.design_version_id AND m2.image_key LIKE 'https://%'),
                ARRAY[m.color]
              ) AS mockup_colors
       FROM products p
       JOIN designs d ON d.design_id = p.design_id
       JOIN designer_profiles dp ON dp.designer_profile_id = d.designer_id
       JOIN categories c ON c.category_id = d.category_id
       JOIN mockups m ON m.mockup_id = p.mockup_id
       JOIN blank_products bp ON bp.blank_product_id = p.blank_product_id
       LEFT JOIN LATERAL (
         SELECT ROUND(AVG(pr.rating)::numeric, 1) AS rating_avg, COUNT(*)::int AS review_count
         FROM product_reviews pr WHERE pr.product_id = p.product_id
       ) rstat ON TRUE
       LEFT JOIN LATERAL (
         SELECT COALESCE(SUM(oi.quantity), 0)::int AS sold_count
         FROM order_items oi
         JOIN product_variants pv ON pv.variant_id = oi.variant_id
         JOIN orders o ON o.order_id = oi.order_id
         WHERE pv.product_id = p.product_id AND o.status NOT IN ('Canceled', 'Refunded')
       ) sstat ON TRUE
       WHERE ${whereSql}
       ORDER BY ${orderSql}
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams,
    );

    return {
      total: countRes.rows[0]?.total || 0,
      page,
      pageSize,
      items: itemsRes.rows,
    };
  }

  async getProductDetail(productId: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId)) {
      throw new NotFoundError("PRODUCT_NOT_FOUND", "Sản phẩm không tồn tại hoặc đã bị gỡ.");
    }
    const res = await query(
      `SELECT p.product_id, p.design_id, p.design_version_id, p.mockup_id, p.blank_product_id,
              p.title, p.base_price, p.status, p.published_at,
              d.description, d.license, d.source_type,
              c.name AS category_name,
              dp.display_name AS designer_name,
              bp.name AS blank_name, bp.brand, bp.print_area, bp.garment_key, bp.default_fabric, bp.available_colors_json,
              m.image_key, m.placement, m.scale, m.offset_x, m.offset_y, m.rotation_deg,
              CASE WHEN m.image_key LIKE 'public:%' THEN '/api/media/' || SUBSTRING(m.image_key FROM 8) ELSE NULL END AS public_image_url,
              COALESCE((SELECT ROUND(AVG(pr.rating)::numeric, 1) FROM product_reviews pr WHERE pr.product_id = p.product_id), 4.9)::text AS rating_avg,
              COALESCE((SELECT COUNT(*)::int FROM product_reviews pr WHERE pr.product_id = p.product_id), 0) AS review_count,
              COALESCE((
                SELECT SUM(oi.quantity)::int
                FROM order_items oi
                JOIN product_variants pv ON pv.variant_id = oi.variant_id
                JOIN orders o ON o.order_id = oi.order_id
                WHERE pv.product_id = p.product_id AND o.status NOT IN ('Canceled', 'Refunded')
              ), 0) AS sold_count
       FROM products p
       JOIN designs d ON d.design_id = p.design_id
       JOIN designer_profiles dp ON dp.designer_profile_id = d.designer_id
       JOIN categories c ON c.category_id = d.category_id
       JOIN blank_products bp ON bp.blank_product_id = p.blank_product_id
       JOIN mockups m ON m.mockup_id = p.mockup_id
       WHERE p.product_id = $1 AND p.status = 'Published' AND d.status = 'Published'`,
      [productId],
    );
    if (!res.rows[0]) throw new NotFoundError("PRODUCT_NOT_FOUND", "Sản phẩm không tồn tại hoặc đã bị gỡ.");

    const [variantsRes, reviewsData, mockupsRes, extraMediaRes] = await Promise.all([
      query(
        `SELECT variant_id, sku, size, color, price_delta, stock, is_available
         FROM product_variants
         WHERE product_id = $1
         ORDER BY color ASC, size ASC`,
        [productId],
      ),
      this.listProductReviews(productId),
      query(
        `SELECT color, image_key, placement, is_primary
         FROM mockups
         WHERE version_id = $1
         ORDER BY is_primary DESC, color ASC`,
        [res.rows[0].design_version_id],
      ),
      query<{ url: string }>(
        `SELECT '/api/media/' || SUBSTRING(image_key FROM 8) AS url
         FROM mockups
         WHERE version_id = $1 AND image_key LIKE 'public:%' AND is_primary = FALSE
         ORDER BY created_at ASC
         LIMIT 6`,
        [res.rows[0].design_version_id],
      ),
    ]);

    return {
      ...res.rows[0],
      extra_images: extraMediaRes.rows.map((r) => r.url),
      variants: variantsRes.rows,
      reviews: reviewsData.items,
      mockups: mockupsRes.rows,
    };
  }

  private garmentMockupCache = new Map<
    string,
    { defaultImage: string | null; colorImages: Record<string, string>; images: string[] }
  >();
  private garmentMockupInFlight = new Map<
    string,
    Promise<{ defaultImage: string | null; colorImages: Record<string, string>; images: string[] }>
  >();

  private async fetchTeeFuryGarmentBySlug(
    slug: string,
    g: string,
    isWomenCrew: boolean,
    cacheKey: string,
  ): Promise<{ defaultImage: string | null; colorImages: Record<string, string>; images: string[] }> {
    const cached = this.garmentMockupCache.get(cacheKey);
    if (cached) return cached;

    const inFlight = this.garmentMockupInFlight.get(cacheKey);
    if (inFlight) return inFlight;

    const empty = { defaultImage: null, colorImages: {}, images: [] };
    const candidates: Array<{ prefix: string; token: string }> =
      g === "long-sleeve"
        ? [{ prefix: "tee-mens-long-sleeved-", token: "tee-men-lon" }]
        : g === "heavy-boxy"
          ? [{ prefix: "tee-mens-heavyweight-", token: "tee-men-hvy" }]
          : g === "oversize-tee"
            ? [{ prefix: "tee-unisex-baseball-", token: "tee-uni-bbl" }]
            : isWomenCrew
              ? [{ prefix: "tee-womens-basic-", token: "tee-wom-bas" }]
              : [{ prefix: "tee-mens-basic-", token: "tee-men-bas" }];

    const promise = (async () => {
      try {
        let allNotFound = true;
        for (const cand of candidates) {
          const targetHandle = `${cand.prefix}${slug}`;
          const resp = await fetch(`https://teefury.com/products/${targetHandle}.json`, {
            signal: AbortSignal.timeout(6500),
            headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
          });
          if (!resp.ok) {
            if (resp.status !== 404) allNotFound = false;
            continue;
          }
          const json = (await resp.json()) as {
            product?: { images?: Array<{ src?: string }> };
          };
          const rawImgs = (json.product?.images || [])
            .map((im) => (im.src || "").split("?")[0])
            .filter((u) => /^https?:\/\//i.test(u) && !/art-file-/i.test(u))
            .map((u) => (/^https:\/\/cdn\.shopify\.com\//i.test(u) ? `${u}?width=900` : u));

          if (rawImgs.length === 0) continue;

          const strictStyleImgs = rawImgs.filter((u) =>
            u.toLowerCase().includes(cand.token),
          );
          if (strictStyleImgs.length === 0) continue;

          const prioritizedImgs =
            g === "heavy-boxy"
              ? [
                  ...strictStyleImgs.filter((u) => /model-tee-men-hvy/i.test(u)),
                  ...strictStyleImgs.filter((u) => /collection-tee-|variant-tee-/i.test(u)),
                  ...strictStyleImgs.filter((u) => !/model-tee-men-hvy|collection-tee-|variant-tee-/i.test(u)),
                ]
              : [
                  ...strictStyleImgs.filter((u) => /collection-tee-|variant-tee-/i.test(u)),
                  ...strictStyleImgs.filter((u) => !/collection-tee-|variant-tee-/i.test(u)),
                ];

          const colorCodeToName: Record<string, string> = {
            blk: "Đen Classic",
            whi: "Trắng Tinh",
            wht: "Trắng Tinh",
            nav: "Xanh Navy",
            blu: "Xanh Navy",
            roy: "Xanh Navy",
            slt: "Xanh Navy",
            cha: "Xám Heather",
            hgr: "Xám Heather",
            gry: "Xám Heather",
            ash: "Xám Heather",
            gre: "Xanh Rừng",
            kel: "Xanh Rừng",
            oli: "Xanh Rừng",
            for: "Xanh Rừng",
            crm: "Đỏ Đô",
            red: "Đỏ Đô",
            mar: "Đỏ Đô",
            brg: "Đỏ Đô",
          };

          const colorImages: Record<string, string> = {};
          for (const u of prioritizedImgs) {
            const cm = u.match(/-color-([a-z0-9]{2,4})/i);
            if (cm) {
              const mapped = colorCodeToName[cm[1].toLowerCase()];
              if (mapped && !colorImages[mapped]) {
                colorImages[mapped] = u;
              }
            }
          }

          const uniqueImgs = Array.from(new Set(prioritizedImgs)).slice(0, 8);
          const result = {
            defaultImage: uniqueImgs[0] || null,
            colorImages,
            images: uniqueImgs,
          };
          this.garmentMockupCache.set(cacheKey, result);
          return result;
        }
        if (allNotFound) {
          this.garmentMockupCache.set(cacheKey, empty);
        }
        return empty;
      } catch {
        return empty;
      } finally {
        this.garmentMockupInFlight.delete(cacheKey);
      }
    })();

    this.garmentMockupInFlight.set(cacheKey, promise);
    return promise;
  }

  private async getProductTeeFurySlug(productId: string): Promise<string | null> {
    const srcRes = await query<{ source_url: string | null }>(
      `SELECT d.source_url
       FROM products p
       JOIN designs d ON d.design_id = p.design_id
       WHERE p.product_id = $1`,
      [productId],
    );
    const sourceUrl = srcRes.rows[0]?.source_url || "";
    const handleMatch = sourceUrl.match(/\/products\/([^/?#]+)/i);
    if (!handleMatch) return null;

    const rawHandle = handleMatch[1];
    const slug = rawHandle
      .replace(/^tee-(?:mens|womens|unisex|youth)-(?:basic|heavyweight|long-sleeved|premium|fitted)-/i, "")
      .trim();
    return slug || null;
  }

  async getProductGarmentMockups(productId: string, garmentKey: string, genderFit?: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId)) {
      return { defaultImage: null, colorImages: {}, images: [] };
    }
    const g = normalizeGarmentKey(garmentKey);
    const isWomenCrew = g === "crew-tee" && genderFit === "Nữ";
    if (g === "crew-tee" && !isWomenCrew) {
      return { defaultImage: null, colorImages: {}, images: [] };
    }

    const normalizedGender = isWomenCrew ? "Nữ" : "Unisex";
    const cacheKey = `${productId}:${g}:${normalizedGender}`;
    const cached = this.garmentMockupCache.get(cacheKey);
    if (cached) return cached;

    const inFlight = this.garmentMockupInFlight.get(cacheKey);
    if (inFlight) return inFlight;

    const slug = await this.getProductTeeFurySlug(productId);
    if (!slug) return { defaultImage: null, colorImages: {}, images: [] };

    return this.fetchTeeFuryGarmentBySlug(slug, g, isWomenCrew, cacheKey);
  }

  async getProductAllGarmentMockups(productId: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId)) {
      return { items: {} };
    }
    const slug = await this.getProductTeeFurySlug(productId);
    if (!slug) return { items: {} };

    const variants: Array<{ key: string; g: string; isWomenCrew: boolean }> = [
      { key: "oversize-tee:Unisex", g: "oversize-tee", isWomenCrew: false },
      { key: "long-sleeve:Unisex", g: "long-sleeve", isWomenCrew: false },
      { key: "heavy-boxy:Unisex", g: "heavy-boxy", isWomenCrew: false },
      { key: "crew-tee:Nữ", g: "crew-tee", isWomenCrew: true },
    ];

    const entries = await Promise.all(
      variants.map(async (v) => {
        const data = await this.fetchTeeFuryGarmentBySlug(
          slug,
          v.g,
          v.isWomenCrew,
          `${productId}:${v.key}`,
        );
        return [v.key, data] as const;
      }),
    );

    const items: Record<
      string,
      { defaultImage: string | null; colorImages: Record<string, string>; images: string[] }
    > = {};
    for (const [k, data] of entries) {
      items[k] = data;
    }
    return { items };
  }

  async listProductReviews(productId: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId)) {
      throw new NotFoundError("PRODUCT_NOT_FOUND", "Không tìm thấy sản phẩm.");
    }
    const [statsRes, rowsRes] = await Promise.all([
      query<{ rating_avg: string | null; review_count: number }>(
        `SELECT ROUND(AVG(rating)::numeric, 1)::text AS rating_avg, COUNT(*)::int AS review_count
         FROM product_reviews WHERE product_id = $1`,
        [productId],
      ),
      query(
        `SELECT pr.review_id, pr.product_id, pr.rating, pr.comment, pr.verified_purchase,
                pr.created_at, u.full_name AS author_name
         FROM product_reviews pr
         JOIN users u ON u.user_id = pr.user_id
         WHERE pr.product_id = $1
         ORDER BY pr.created_at DESC
         LIMIT 50`,
        [productId],
      ),
    ]);
    return {
      ratingAvg: Number(statsRes.rows[0]?.rating_avg || 0),
      reviewCount: statsRes.rows[0]?.review_count || 0,
      items: rowsRes.rows,
    };
  }

  async upsertProductReview(
    userId: string,
    productId: string,
    input: { rating: number; comment: string },
  ) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId)) {
      throw new NotFoundError("PRODUCT_NOT_FOUND", "Không tìm thấy sản phẩm.");
    }
    const prodExists = await query(`SELECT 1 FROM products WHERE product_id = $1 AND status = 'Published'`, [
      productId,
    ]);
    if (prodExists.rows.length === 0) {
      throw new NotFoundError("PRODUCT_NOT_FOUND", "Không tìm thấy sản phẩm.");
    }

    const boughtOrder = await query<{ order_id: string }>(
      `SELECT o.order_id
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.order_id
       JOIN product_variants pv ON pv.variant_id = oi.variant_id
       WHERE o.user_id = $1 AND pv.product_id = $2 AND o.status NOT IN ('Canceled', 'Refunded')
       ORDER BY o.created_at DESC LIMIT 1`,
      [userId, productId],
    );

    const ins = await query(
      `INSERT INTO product_reviews (product_id, user_id, order_id, rating, comment, verified_purchase)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (product_id, user_id) DO UPDATE SET
         rating = EXCLUDED.rating,
         comment = EXCLUDED.comment,
         order_id = COALESCE(EXCLUDED.order_id, product_reviews.order_id),
         verified_purchase = (product_reviews.verified_purchase OR EXCLUDED.verified_purchase),
         updated_at = NOW()
       RETURNING review_id, product_id, rating, comment, verified_purchase, created_at`,
      [
        productId,
        userId,
        boughtOrder.rows[0]?.order_id || null,
        input.rating,
        input.comment.trim(),
        Boolean(boughtOrder.rows[0]),
      ],
    );
    const list = await this.listProductReviews(productId);
    return { review: ins.rows[0], ...list };
  }

  async getWishlist(userId: string) {
    const res = await query<{
      wishlist_id: string;
      product_id: string;
      title: string;
      base_price: string;
      designer_name: string;
      category_name: string;
      created_at: string;
    }>(
      `SELECT w.wishlist_id, w.product_id, p.title, p.base_price,
              dp.display_name AS designer_name, c.name AS category_name, w.created_at
       FROM wishlists w
       JOIN products p ON p.product_id = w.product_id
       JOIN designs d ON d.design_id = p.design_id
       JOIN designer_profiles dp ON dp.designer_profile_id = d.designer_id
       JOIN categories c ON c.category_id = d.category_id
       WHERE w.user_id = $1 AND p.status = 'Published'
       ORDER BY w.created_at DESC`,
      [userId],
    );
    return {
      productIds: res.rows.map((r) => r.product_id),
      items: res.rows,
    };
  }

  async toggleWishlist(userId: string, productId: string) {
    const existing = await query<{ wishlist_id: string }>(
      `SELECT wishlist_id FROM wishlists WHERE user_id = $1 AND product_id = $2`,
      [userId, productId],
    );
    let liked = false;
    if (existing.rows[0]) {
      await query(`DELETE FROM wishlists WHERE wishlist_id = $1`, [existing.rows[0].wishlist_id]);
      liked = false;
    } else {
      await query(`INSERT INTO wishlists (user_id, product_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [
        userId,
        productId,
      ]);
      liked = true;
    }
    const list = await this.getWishlist(userId);
    return { liked, ...list };
  }

  // ---- Cart (UC-C04) ----
  async getCart(userId: string) {
    const cartRes = await query<{ cart_id: string }>(
      `INSERT INTO carts (user_id) VALUES ($1)
       ON CONFLICT (user_id) DO UPDATE SET updated_at = NOW()
       RETURNING cart_id`,
      [userId],
    );
    const cartId = cartRes.rows[0].cart_id;

    const itemsRes = await query<{
      cart_item_id: string;
      product_id: string;
      variant_id: string;
      design_version_id: string;
      garment_key: string;
      fabric_key: string;
      gender_fit: string;
      print_side: string;
      blank_style: string;
      quantity: number;
      title: string;
      base_price: string;
      product_status: string;
      sku: string;
      size: string;
      color: string;
      price_delta: string;
      is_available: boolean;
      stock: number;
      mockup_image_key: string | null;
      public_image_url: string | null;
    }>(
      `SELECT ci.cart_item_id, ci.product_id, ci.variant_id, ci.design_version_id,
              ci.garment_key, ci.fabric_key, ci.gender_fit, ci.print_side, ci.blank_style,
              ci.quantity, p.title, p.base_price, p.status AS product_status,
              pv.sku, pv.size, pv.color, pv.price_delta, pv.is_available, pv.stock,
              (
                SELECT m.image_key
                FROM mockups m
                WHERE m.version_id = p.design_version_id
                ORDER BY (m.color = pv.color) DESC, m.is_primary DESC, m.created_at ASC
                LIMIT 1
              ) AS mockup_image_key,
              (
                SELECT CASE WHEN m.image_key LIKE 'public:%' THEN '/api/media/' || SUBSTRING(m.image_key FROM 8) ELSE NULL END
                FROM mockups m
                WHERE m.version_id = p.design_version_id
                ORDER BY (m.color = pv.color) DESC, m.is_primary DESC, m.created_at ASC
                LIMIT 1
              ) AS public_image_url
       FROM cart_items ci
       JOIN products p ON p.product_id = ci.product_id
       JOIN product_variants pv ON pv.variant_id = ci.variant_id
       WHERE ci.cart_id = $1
       ORDER BY ci.added_at DESC`,
      [cartId],
    );

    const enrichedItems = itemsRes.rows.map((row) => {
      const customDelta = computeCustomizationDelta(row.garment_key, row.fabric_key);
      const unitPrice = Number(row.base_price) + Number(row.price_delta) + customDelta;
      return {
        ...row,
        customization_delta: String(customDelta),
        unit_price: String(unitPrice),
      };
    });

    return { cartId, items: enrichedItems };
  }

  async addToCart(
    userId: string,
    variantId: string,
    qty: number,
    options?: {
      garmentKey?: string;
      fabricKey?: string;
      genderFit?: string;
      printSide?: string;
      blankStyle?: string;
    },
  ) {
    if (qty < 1 || qty > 99) {
      throw new BadRequestError("INVALID_QUANTITY", "Số lượng phải nằm trong khoảng 1..99.");
    }
    const varRes = await query<{
      variant_id: string;
      product_id: string;
      design_version_id: string;
      product_status: string;
      is_available: boolean;
      stock: number;
    }>(
      `SELECT pv.variant_id, p.product_id, p.design_version_id, p.status AS product_status,
              pv.is_available, pv.stock
       FROM product_variants pv
       JOIN products p ON p.product_id = pv.product_id
       WHERE pv.variant_id = $1`,
      [variantId],
    );
    const variant = varRes.rows[0];
    if (!variant) throw new NotFoundError("VARIANT_NOT_FOUND", "Biến thể sản phẩm không tồn tại.");
    if (variant.product_status !== "Published" || !variant.is_available) {
      throw new ConflictError("VARIANT_UNAVAILABLE", "Sản phẩm hoặc size/màu này hiện tạm ngừng bán.");
    }

    const garmentKey = normalizeGarmentKey(options?.garmentKey);
    const fabricKey = normalizeFabricKey(options?.fabricKey);
    const genderFit = normalizeGenderFit(options?.genderFit);
    const printSide = normalizePrintSide(options?.printSide);
    const blankStyle = buildCanonicalBlankStyle({ garmentKey, fabricKey, genderFit });

    const cartRes = await query<{ cart_id: string }>(
      `INSERT INTO carts (user_id) VALUES ($1)
       ON CONFLICT (user_id) DO UPDATE SET updated_at = NOW()
       RETURNING cart_id`,
      [userId],
    );
    const cartId = cartRes.rows[0].cart_id;

    // Check aggregate variant qty currently in user's cart against available stock
    const sumRes = await query<{ existing_qty: number }>(
      `SELECT COALESCE(SUM(quantity), 0)::int AS existing_qty
       FROM cart_items
       WHERE cart_id = $1 AND variant_id = $2`,
      [cartId, variant.variant_id],
    );
    const currentVariantQty = sumRes.rows[0]?.existing_qty || 0;
    if (variant.stock <= 0 || currentVariantQty + qty > variant.stock) {
      throw new ConflictError(
        "OUT_OF_STOCK",
        variant.stock <= 0
          ? "Phiên bản màu/size này tạm thời hết hàng."
          : `Số lượng vượt quá tồn kho khả dụng (còn ${variant.stock} sản phẩm).`,
        { stock: variant.stock, requestedTotal: currentVariantQty + qty },
      );
    }

    await query(
      `INSERT INTO cart_items (
         cart_id, product_id, variant_id, design_version_id,
         garment_key, fabric_key, gender_fit, print_side, blank_style, quantity
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (cart_id, variant_id, garment_key, fabric_key, gender_fit, print_side) DO UPDATE
       SET quantity = LEAST(99, cart_items.quantity + EXCLUDED.quantity),
           blank_style = EXCLUDED.blank_style`,
      [
        cartId,
        variant.product_id,
        variant.variant_id,
        variant.design_version_id,
        garmentKey,
        fabricKey,
        genderFit,
        printSide,
        blankStyle,
        qty,
      ],
    );
    return this.getCart(userId);
  }

  async updateCartItem(userId: string, cartItemId: string, qty: number) {
    if (qty < 1 || qty > 99) {
      throw new BadRequestError("INVALID_QUANTITY", "Số lượng phải nằm trong khoảng 1..99.");
    }
    const check = await query<{ cart_id: string; variant_id: string; stock: number; is_available: boolean }>(
      `SELECT ci.cart_id, ci.variant_id, pv.stock, pv.is_available
       FROM cart_items ci
       JOIN carts c ON c.cart_id = ci.cart_id
       JOIN product_variants pv ON pv.variant_id = ci.variant_id
       WHERE ci.cart_item_id = $1 AND c.user_id = $2`,
      [cartItemId, userId],
    );
    const cur = check.rows[0];
    if (!cur) throw new NotFoundError("CART_ITEM_NOT_FOUND", "Không tìm thấy dòng giỏ hàng.");
    if (!cur.is_available || cur.stock < qty) {
      throw new ConflictError(
        "OUT_OF_STOCK",
        `Số lượng yêu cầu (${qty}) vượt quá tồn kho còn lại (${cur.stock}).`,
        { stock: cur.stock },
      );
    }
    await query(`UPDATE cart_items SET quantity = $2 WHERE cart_item_id = $1`, [cartItemId, qty]);
    return this.getCart(userId);
  }

  async removeCartItem(userId: string, cartItemId: string) {
    await query(
      `DELETE FROM cart_items ci
       USING carts c
       WHERE ci.cart_item_id = $1 AND ci.cart_id = c.cart_id AND c.user_id = $2`,
      [cartItemId, userId],
    );
    return this.getCart(userId);
  }

  async clearCart(userId: string) {
    await query(
      `DELETE FROM cart_items ci
       USING carts c
       WHERE ci.cart_id = c.cart_id AND c.user_id = $1`,
      [userId],
    );
    return this.getCart(userId);
  }

  // ---- Checkout & Payment + IPN (UC-C05, FR-C-06, FR-C-07, NFR-09) ----
  evaluateCoupon(code: string | undefined, subtotal: number, shippingFee: number) {
    const clean = (code || "").trim().toUpperCase();
    if (!clean) return { couponCode: null as string | null, discountAmount: 0 };
    if (clean === "TEECRAFT" || clean === "TEECRAFT15") {
      return {
        couponCode: clean,
        discountAmount: Math.min(Math.max(0, subtotal - 1000), Math.round(subtotal * 0.15)),
      };
    }
    if (clean === "TEECRAFT50" && subtotal >= 250000) {
      return {
        couponCode: clean,
        discountAmount: Math.min(Math.max(0, subtotal - 1000), 50000),
      };
    }
    if (clean === "FREESHIP") {
      return { couponCode: clean, discountAmount: shippingFee };
    }
    return { couponCode: null as string | null, discountAmount: 0 };
  }

  async checkout(
    userId: string,
    input: {
      addressId: string;
      shippingMethod: "STANDARD" | "EXPRESS";
      paymentGateway: "VNPAY" | "MOMO" | "VIETQR" | "COD";
      policyAccepted: boolean;
      couponCode?: string;
    },
  ) {
    if (!input.policyAccepted) {
      throw new UnprocessableError(
        "POLICY_CONSENT_REQUIRED",
        "Vui lòng xác nhận Chính sách đổi trả POD 7 ngày trước khi thanh toán.",
      );
    }

    const result = await withTransaction(async (client) => {
      const addrRes = await client.query<{
        address_id: string;
        recipient_name: string;
        phone: string;
        street_address: string;
        ward: string;
        district: string;
        province: string;
      }>(
        `SELECT address_id, recipient_name, phone, street_address, ward, district, province
         FROM addresses WHERE address_id = $1 AND user_id = $2`,
        [input.addressId, userId],
      );
      const addr = addrRes.rows[0];
      if (!addr) throw new BadRequestError("INVALID_ADDRESS", "Địa chỉ nhận hàng không hợp lệ.");

      const cartItemsRes = await client.query<{
        cart_item_id: string;
        product_id: string;
        variant_id: string;
        design_version_id: string;
        garment_key: string;
        fabric_key: string;
        gender_fit: string;
        print_side: string;
        blank_style: string;
        mockup_id: string;
        title: string;
        sku: string;
        size: string;
        color: string;
        quantity: number;
        base_price: string;
        price_delta: string;
        product_status: string;
        design_status: string;
        is_available: boolean;
        stock: number;
      }>(
        `SELECT ci.cart_item_id, ci.product_id, ci.variant_id, ci.design_version_id,
                ci.garment_key, ci.fabric_key, ci.gender_fit, ci.print_side, ci.blank_style,
                p.mockup_id, p.title, pv.sku, pv.size, pv.color, ci.quantity,
                p.base_price, pv.price_delta,
                p.status AS product_status, d.status AS design_status, pv.is_available, pv.stock
         FROM cart_items ci
         JOIN carts c ON c.cart_id = ci.cart_id
         JOIN products p ON p.product_id = ci.product_id
         JOIN designs d ON d.design_id = p.design_id
         JOIN product_variants pv ON pv.variant_id = ci.variant_id
         WHERE c.user_id = $1`,
        [userId],
      );

      const items = cartItemsRes.rows;
      if (items.length === 0) {
        throw new UnprocessableError("EMPTY_CART", "Giỏ hàng đang trống.");
      }

      const invalidItem = items.find(
        (it) => it.product_status !== "Published" || it.design_status !== "Published" || !it.is_available,
      );
      if (invalidItem) {
        throw new UnprocessableError(
          "ITEM_UNAVAILABLE_OR_TAKEDOWN",
          `Sản phẩm "${invalidItem.title}" vừa bị gỡ hoặc tạm ngưng bán, vui lòng cập nhật giỏ hàng.`,
          { productId: invalidItem.product_id, variantId: invalidItem.variant_id },
        );
      }

      // Lock & decrement stock atomically per line to prevent overselling
      const pricedItems = [];
      for (const it of items) {
        const stockDeduct = await client.query<{ stock: number }>(
          `UPDATE product_variants
           SET stock = stock - $2
           WHERE variant_id = $1 AND stock >= $2 AND is_available = TRUE
           RETURNING stock`,
          [it.variant_id, it.quantity],
        );
        if ((stockDeduct.rowCount ?? 0) === 0) {
          throw new ConflictError(
            "OUT_OF_STOCK",
            `Sản phẩm "${it.title}" (${it.color} / ${it.size}) không đủ tồn kho để đặt ${it.quantity} chiếc.`,
            { productId: it.product_id, variantId: it.variant_id },
          );
        }
        const unitPrice =
          Number(it.base_price) +
          Number(it.price_delta) +
          computeCustomizationDelta(it.garment_key, it.fabric_key);
        pricedItems.push({ ...it, unitPrice });
      }

      const subtotal = pricedItems.reduce((s, it) => s + it.unitPrice * it.quantity, 0);
      const { shippingFee } = computeDynamicShippingFee({
        province: addr.province,
        subtotal,
        shippingMethod: input.shippingMethod,
      });
      const coupon = this.evaluateCoupon(input.couponCode, subtotal, shippingFee);
      const totalAmount = Math.max(1000, subtotal + shippingFee - coupon.discountAmount);
      const orderCode = `TC-${new Date().getFullYear()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
      const addressSnapshot = {
        recipient: addr.recipient_name,
        phone: addr.phone,
        street: addr.street_address,
        ward: addr.ward,
        district: addr.district,
        province: addr.province,
        shippingMethod: input.shippingMethod,
        ...(coupon.couponCode
          ? { couponCode: coupon.couponCode, discountAmount: coupon.discountAmount }
          : {}),
      };

      const isCod = input.paymentGateway === "COD";
      const ordIns = await client.query<{ order_id: string }>(
        `INSERT INTO orders (
           order_code, user_id, shipping_address_ref, shipping_address_snapshot,
           policy_version, policy_accepted_at, subtotal, shipping_fee, total_amount, status, approval_actor
         ) VALUES ($1, $2, $3, $4, 'POD-7D-v1', NOW(), $5, $6, $7, $8, $9)
         RETURNING order_id`,
        [
          orderCode,
          userId,
          addr.address_id,
          JSON.stringify(addressSnapshot),
          subtotal,
          shippingFee,
          totalAmount,
          isCod ? "Approved" : "PendingPayment",
          isCod ? "SYSTEM" : null,
        ],
      );
      const orderId = ordIns.rows[0].order_id;

      for (const it of pricedItems) {
        const gKey = normalizeGarmentKey(it.garment_key);
        const fKey = normalizeFabricKey(it.fabric_key);
        const fit = normalizeGenderFit(it.gender_fit);
        const side = normalizePrintSide(it.print_side);
        const styleSnap =
          it.blank_style || buildCanonicalBlankStyle({ garmentKey: gKey, fabricKey: fKey, genderFit: fit });
        await client.query(
          `INSERT INTO order_items (
             order_id, variant_id, design_version_id, mockup_id,
             title_snapshot, sku_snapshot, size_snapshot, color_snapshot,
             garment_key, fabric_key, gender_fit, print_side, blank_style_snapshot,
             unit_price, quantity, item_source
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 'PUBLISHED_CATALOG')`,
          [
            orderId,
            it.variant_id,
            it.design_version_id,
            it.mockup_id,
            it.title,
            it.sku,
            it.size,
            it.color,
            gKey,
            fKey,
            fit,
            side,
            styleSnap,
            it.unitPrice,
            it.quantity,
          ],
        );
      }

      if (isCod) {
        await client.query(
          `DELETE FROM cart_items ci USING carts c WHERE ci.cart_id = c.cart_id AND c.user_id = $1`,
          [userId],
        );
      }

      const idempotencyKey = `pay_${orderCode}_${crypto.randomUUID().slice(0, 8)}`;
      const payIns = await client.query<{ payment_id: string }>(
        `INSERT INTO payments (order_id, gateway, idempotency_key, amount, status)
         VALUES ($1, $2, $3, $4, 'Pending')
         RETURNING payment_id`,
        [orderId, input.paymentGateway, idempotencyKey, totalAmount],
      );

      return {
        orderId,
        orderCode,
        paymentId: payIns.rows[0].payment_id,
        idempotencyKey,
        subtotal,
        shippingFee,
        discountAmount: coupon.discountAmount,
        couponCode: coupon.couponCode,
        totalAmount,
        shippingAddressRef: addr.address_id,
        isCod,
      };
    });

    if (result.isCod) {
      eventBus.emit("order.approved", {
        orderId: result.orderId,
        orderCode: result.orderCode,
        shippingAddressRef: result.shippingAddressRef,
      });
      return {
        ...result,
        status: "Approved",
        paymentStatus: "Pending",
        amount: result.totalAmount,
        gateway: "COD" as const,
        paymentUrl: "",
        qrPayload: "",
        gatewayRef: `COD-${result.orderCode}`,
      };
    }

    const gateway = getPaymentGateway(input.paymentGateway);
    const paymentSession = await gateway.createPayment({
      orderId: result.orderId,
      orderCode: result.orderCode,
      amount: result.totalAmount,
      idempotencyKey: result.idempotencyKey,
    });

    return {
      ...result,
      status: "PendingPayment",
      paymentStatus: "Pending",
      amount: result.totalAmount,
      gateway: input.paymentGateway,
      ...paymentSession,
    };
  }

  /** Handle async IPN callback (NFR-09: HMAC, amount check, idempotent gateway_txn_id, auto-approve SYSTEM) */
  async handlePaymentIpn(input: {
    orderCode: string;
    gatewayTxnId: string;
    amount: number;
    status: "Success" | "Failed" | "Timeout";
    gateway?: string;
    signature: string;
    rawPayload?: Record<string, unknown>;
  }) {
    const gateway = getPaymentGateway(input.gateway || "VNPAY");
    if (
      !gateway.verifyIpnSignature(
        {
          orderCode: input.orderCode,
          gatewayTxnId: input.gatewayTxnId,
          amount: input.amount,
          status: input.status,
        },
        input.signature,
      )
    ) {
      throw new UnauthorizedError("INVALID_IPN_SIGNATURE", "Chữ ký IPN không hợp lệ.");
    }

    const txResult = await withTransaction(async (client) => {
      // Idempotency check on gateway_txn_id (NFR-09)
      const dupTxn = await client.query<{ payment_id: string; status: string; order_id: string }>(
        `SELECT payment_id, status, order_id FROM payments WHERE gateway_txn_id = $1`,
        [input.gatewayTxnId],
      );
      if (dupTxn.rows[0] && dupTxn.rows[0].status === "Success") {
        return {
          accepted: true,
          duplicate: true,
          action: "NO_OP_IDEMPOTENT",
          orderId: dupTxn.rows[0].order_id,
          emitApproved: false,
        };
      }

      const ordRes = await client.query<{
        order_id: string;
        order_code: string;
        user_id: string;
        shipping_address_ref: string;
        total_amount: string;
        status: string;
      }>(
        `SELECT order_id, order_code, user_id, shipping_address_ref, total_amount, status
         FROM orders WHERE order_code = $1 FOR UPDATE`,
        [input.orderCode],
      );
      const order = ordRes.rows[0];
      if (!order) throw new NotFoundError("ORDER_NOT_FOUND", "Không tìm thấy đơn hàng.");

      if (["Canceled", "Refunded"].includes(order.status)) {
        throw new ConflictError("ORDER_NOT_PAYABLE", "Đơn hàng đã hủy hoặc đã hoàn tiền.");
      }

      if (Math.round(Number(order.total_amount)) !== Math.round(input.amount)) {
        throw new BadRequestError("AMOUNT_MISMATCH", "Số tiền thanh toán IPN không khớp tổng đơn.");
      }

      const payRes = await client.query<{ payment_id: string; status: string }>(
        `SELECT payment_id, status FROM payments
         WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [order.order_id],
      );
      const payment = payRes.rows[0];
      if (!payment) throw new NotFoundError("PAYMENT_NOT_FOUND", "Không tìm thấy phiên thanh toán.");
      if (payment.status === "Success") {
        return {
          accepted: true,
          duplicate: true,
          action: "NO_OP_IDEMPOTENT",
          orderId: order.order_id,
          emitApproved: false,
        };
      }

      await client.query(
        `UPDATE payments
         SET status = $2, gateway_txn_id = $3, raw_ipn_payload = $4,
             paid_at = COALESCE($5::timestamptz, paid_at),
             updated_at = NOW()
         WHERE payment_id = $1`,
        [
          payment.payment_id,
          input.status,
          input.gatewayTxnId,
          JSON.stringify(input.rawPayload || input),
          input.status === "Success" ? new Date().toISOString() : null,
        ],
      );

      let emitApproved = false;
      if (input.status === "Success") {
        // MVP Core Auto-Approve (FR-F-04): all items are PUBLISHED_CATALOG -> Order.Approved (actor = SYSTEM)
        await client.query(
          `UPDATE orders SET status = 'Approved', approval_actor = 'SYSTEM', updated_at = NOW()
           WHERE order_id = $1 AND status = 'PendingPayment'`,
          [order.order_id],
        );
        await client.query(
          `DELETE FROM cart_items ci
           USING carts c
           WHERE ci.cart_id = c.cart_id
             AND c.user_id = $1
             AND EXISTS (
               SELECT 1 FROM order_items oi
               WHERE oi.order_id = $2
                 AND oi.variant_id = ci.variant_id
                 AND oi.garment_key = ci.garment_key
                 AND oi.fabric_key = ci.fabric_key
                 AND oi.gender_fit = ci.gender_fit
                 AND oi.print_side = ci.print_side
             )`,
          [order.user_id, order.order_id],
        );
        emitApproved = true;
      }

      return {
        accepted: true,
        duplicate: false,
        orderId: order.order_id,
        orderCode: order.order_code,
        shippingAddressRef: order.shipping_address_ref,
        paymentStatus: input.status,
        orderStatus: input.status === "Success" ? "Approved" : order.status,
        emitApproved,
      };
    });

    if (txResult.emitApproved) {
      eventBus.emit("order.approved", {
        orderId: txResult.orderId,
        orderCode: txResult.orderCode!,
        shippingAddressRef: txResult.shippingAddressRef!,
      });
    }

    return txResult;
  }

  /** Helper for local sandbox button on UI (generates valid HMAC & routes through handlePaymentIpn) */
  async triggerSandboxOutcome(input: {
    orderCode: string;
    outcome: "Success" | "Failed" | "Timeout";
    gateway?: string;
    actorUserId?: string;
    actorRole?: string;
  }) {
    if (!env.allowSandboxPayment) {
      throw new ForbiddenError("SANDBOX_DISABLED", "Thanh toán sandbox đã bị khóa trên môi trường Production.");
    }
    const ord = await query<{ user_id: string; total_amount: string }>(
      `SELECT user_id, total_amount FROM orders WHERE order_code = $1`,
      [input.orderCode],
    );
    if (!ord.rows[0]) throw new NotFoundError("ORDER_NOT_FOUND", "Không tìm thấy đơn hàng.");
    if (
      input.actorUserId &&
      ord.rows[0].user_id !== input.actorUserId &&
      !["ADMIN", "OPS"].includes(input.actorRole || "")
    ) {
      throw new ForbiddenError("NOT_ORDER_OWNER", "Bạn không có quyền thao tác thanh toán cho đơn hàng của người khác.");
    }
    const amount = Math.round(Number(ord.rows[0].total_amount));
    const gatewayTxnId = `${(input.gateway || "VNPAY").toUpperCase()}-${Date.now()}`;
    const signature = computeIpnSignature({
      orderCode: input.orderCode,
      gatewayTxnId,
      amount,
      status: input.outcome,
    });
    return this.handlePaymentIpn({
      orderCode: input.orderCode,
      gatewayTxnId,
      amount,
      status: input.outcome,
      gateway: input.gateway || "VNPAY",
      signature,
    });
  }

  async retryFailedPayment(userId: string, orderId: string, gatewayCode: "VNPAY" | "MOMO" | "VIETQR" | "COD") {
    const ordRes = await query<{
      order_id: string;
      order_code: string;
      user_id: string;
      shipping_address_ref: string;
      total_amount: string;
      status: string;
    }>(`SELECT order_id, order_code, user_id, shipping_address_ref, total_amount, status FROM orders WHERE order_id = $1`, [
      orderId,
    ]);
    const ord = ordRes.rows[0];
    if (!ord) throw new NotFoundError("ORDER_NOT_FOUND", "Không tìm thấy đơn hàng.");
    if (ord.user_id !== userId) throw new ForbiddenError("FORBIDDEN", "Không có quyền thao tác đơn này.");
    if (ord.status !== "PendingPayment") {
      throw new ConflictError("INVALID_ORDER_STATE", "Chỉ thanh toán lại được khi đơn đang Chờ thanh toán.");
    }

    const latestPay = await query<{ status: string }>(
      `SELECT status FROM payments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [orderId],
    );
    if (latestPay.rows[0]?.status === "Timeout") {
      throw new ConflictError(
        "PAYMENT_TIMEOUT_RECONCILING",
        "Giao dịch đang chờ đối soát, không thể tạo giao dịch mới lúc này.",
      );
    }

    const idempotencyKey = `pay_retry_${ord.order_code}_${crypto.randomUUID().slice(0, 8)}`;
    const ins = await query<{ payment_id: string }>(
      `INSERT INTO payments (order_id, gateway, idempotency_key, amount, status)
       VALUES ($1, $2, $3, $4, 'Pending')
       RETURNING payment_id`,
      [orderId, gatewayCode, idempotencyKey, Number(ord.total_amount)],
    );

    if (gatewayCode === "COD") {
      await query(
        `UPDATE orders SET status = 'Approved', approval_actor = 'SYSTEM', updated_at = NOW() WHERE order_id = $1`,
        [orderId],
      );
      await query(`DELETE FROM cart_items ci USING carts c WHERE ci.cart_id = c.cart_id AND c.user_id = $1`, [userId]);
      eventBus.emit("order.approved", {
        orderId: ord.order_id,
        orderCode: ord.order_code,
        shippingAddressRef: ord.shipping_address_ref,
      });
      return { paymentId: ins.rows[0].payment_id, idempotencyKey, paymentUrl: "", qrPayload: "", gatewayRef: `COD-${ord.order_code}` };
    }

    const gw = getPaymentGateway(gatewayCode);
    const session = await gw.createPayment({
      orderId: ord.order_id,
      orderCode: ord.order_code,
      amount: Number(ord.total_amount),
      idempotencyKey,
    });
    return { paymentId: ins.rows[0].payment_id, idempotencyKey, ...session };
  }

  async listCustomerOrders(userId: string) {
    const res = await query(
      `SELECT o.order_id, o.order_code, o.subtotal, o.shipping_fee, o.total_amount,
              o.status, o.approval_actor, o.shipping_address_snapshot, o.policy_accepted_at, o.created_at,
              p.status AS payment_status, p.gateway,
              po.status AS production_status, po.revoke_status,
              s.tracking_number, s.carrier_code, s.delivered_at,
              COALESCE((
                SELECT json_agg(json_build_object(
                  'orderItemId', oi.order_item_id,
                  'title', oi.title_snapshot,
                  'sku', oi.sku_snapshot,
                  'size', oi.size_snapshot,
                  'color', oi.color_snapshot,
                  'garmentKey', oi.garment_key,
                  'fabricKey', oi.fabric_key,
                  'genderFit', oi.gender_fit,
                  'printSide', oi.print_side,
                  'blankStyle', oi.blank_style_snapshot,
                  'unitPrice', oi.unit_price,
                  'quantity', oi.quantity,
                  'imageUrl', (
                    SELECT CASE
                      WHEN m.image_key LIKE 'http%' THEN m.image_key
                      WHEN m.image_key LIKE 'public:%' THEN '/api/media/' || SUBSTRING(m.image_key FROM 8)
                      ELSE NULL
                    END
                    FROM mockups m
                    WHERE m.version_id = oi.design_version_id
                    ORDER BY (m.color = oi.color_snapshot) DESC, m.is_primary DESC, m.created_at ASC
                    LIMIT 1
                  )
                ))
                FROM order_items oi WHERE oi.order_id = o.order_id
              ), '[]'::json) AS items
       FROM orders o
       LEFT JOIN LATERAL (
         SELECT status, gateway FROM payments WHERE order_id = o.order_id ORDER BY created_at DESC LIMIT 1
       ) p ON TRUE
       LEFT JOIN LATERAL (
         SELECT job.status, CASE WHEN job.status = 'Acknowledged' AND r.decision IS NULL
           AND r.production_order_id IS NOT NULL THEN 'PENDING' ELSE r.decision END AS revoke_status
         FROM production_orders job LEFT JOIN factory_revoke_requests r USING (production_order_id)
         WHERE job.order_id = o.order_id ORDER BY job.created_at DESC LIMIT 1
       ) po ON TRUE
       LEFT JOIN LATERAL (
         SELECT tracking_number, carrier_code, delivered_at FROM shipments WHERE order_id = o.order_id ORDER BY created_at DESC LIMIT 1
       ) s ON TRUE
       WHERE o.user_id = $1
       ORDER BY o.created_at DESC`,
      [userId],
    );
    return res.rows;
  }

  async listAdminOrders(statusFilter?: string) {
    const params: unknown[] = [];
    let where = "1=1";
    if (statusFilter && statusFilter !== "ALL") {
      params.push(statusFilter);
      where = `o.status = $1`;
    }
    const res = await query(
      `SELECT o.order_id, o.order_code, o.total_amount, o.status, o.approval_actor,
              o.shipping_address_snapshot, o.created_at,
              u.full_name AS customer_name, u.email AS customer_email, u.phone AS customer_phone,
              p.status AS payment_status, p.gateway
       FROM orders o
       JOIN users u ON u.user_id = o.user_id
       LEFT JOIN LATERAL (
         SELECT status, gateway FROM payments WHERE order_id = o.order_id ORDER BY created_at DESC LIMIT 1
       ) p ON TRUE
       WHERE ${where}
       ORDER BY o.created_at DESC
       LIMIT 100`,
      params,
    );
    return res.rows;
  }

  async listAdminVariants() {
    const res = await query(
      `SELECT pv.variant_id, pv.sku, pv.size, pv.color, pv.price_delta, pv.stock, pv.is_available,
              p.title AS product_title, p.base_price, p.status AS product_status
       FROM product_variants pv
       JOIN products p ON p.product_id = pv.product_id
       ORDER BY p.published_at DESC, pv.sku ASC
       LIMIT 60`,
    );
    return res.rows;
  }

  async updateVariant(variantId: string, input: { isAvailable?: boolean; stock?: number }) {
    const upd = await query(
      `UPDATE product_variants
       SET is_available = COALESCE($2, is_available),
           stock = COALESCE($3, stock)
       WHERE variant_id = $1
       RETURNING *`,
      [variantId, input.isAvailable ?? null, input.stock ?? null],
    );
    if (!upd.rows[0]) throw new NotFoundError("VARIANT_NOT_FOUND", "Không tìm thấy biến thể SKU.");
    return upd.rows[0];
  }

  quoteShippingFee(input: {
    province?: string;
    subtotal: number;
    shippingMethod: "STANDARD" | "EXPRESS";
  }) {
    return computeDynamicShippingFee(input);
  }

  /** VietQR auto-reconciliation webhook compatible with SePay / Casso / PayOS bank notifications. */
  async handleVietQrBankWebhook(input: {
    token: string;
    transactionId: string | number;
    content: string;
    transferAmount: number;
    bankGateway?: string;
    rawPayload?: Record<string, unknown>;
  }) {
    const cleanToken = (input.token || "").replace(/^(Bearer|Apikey)\s+/i, "").trim();
    if (!cleanToken || !safeCompareHex(cleanToken, env.vietqrWebhookToken)) {
      throw new UnauthorizedError("UNAUTHORIZED_VIETQR_WEBHOOK", "Token xác thực webhook VietQR không hợp lệ.");
    }

    const orderCode = extractOrderCodeFromBankContent(input.content);
    if (!orderCode) {
      throw new BadRequestError(
        "ORDER_CODE_NOT_FOUND_IN_MEMO",
        "Nội dung chuyển khoản không chứa mã đơn TeeCraft hợp lệ (TC-YYYY-XXXXXXXX).",
      );
    }

    const gatewayTxnId = `VIETQR-BANK-${String(input.transactionId).trim()}`;
    const txOut = await withTransaction(async (client) => {
      const dup = await client.query<{ payment_id: string; order_id: string; status: string }>(
        `SELECT payment_id, order_id, status FROM payments WHERE gateway_txn_id = $1`,
        [gatewayTxnId],
      );
      if (dup.rows[0]?.status === "Success") {
        return {
          accepted: true,
          duplicate: true,
          action: "NO_OP_IDEMPOTENT",
          orderId: dup.rows[0].order_id,
          orderCode,
          emitApproved: false,
          shippingAddressRef: "",
        };
      }

      const ordRes = await client.query<{
        order_id: string;
        order_code: string;
        user_id: string;
        shipping_address_ref: string;
        total_amount: string;
        status: string;
      }>(
        `SELECT order_id, order_code, user_id, shipping_address_ref, total_amount, status
         FROM orders WHERE order_code = $1 FOR UPDATE`,
        [orderCode],
      );
      const ord = ordRes.rows[0];
      if (!ord) throw new NotFoundError("ORDER_NOT_FOUND", `Không tìm thấy đơn ${orderCode}.`);

      if (["Canceled", "Refunded"].includes(ord.status)) {
        throw new ConflictError("ORDER_NOT_PAYABLE", `Đơn ${orderCode} đang ở trạng thái ${ord.status}.`);
      }

      if (ord.status !== "PendingPayment") {
        return {
          accepted: true,
          duplicate: true,
          action: "ALREADY_PAID_OR_APPROVED",
          orderId: ord.order_id,
          orderCode: ord.order_code,
          emitApproved: false,
          shippingAddressRef: ord.shipping_address_ref,
        };
      }

      const requiredAmount = Math.round(Number(ord.total_amount));
      const receivedAmount = Math.round(Number(input.transferAmount || 0));
      if (receivedAmount < requiredAmount) {
        throw new BadRequestError(
          "UNDERPAID_TRANSFER",
          `Số tiền chuyển khoản (${receivedAmount}đ) nhỏ hơn tổng đơn (${requiredAmount}đ).`,
        );
      }

      const payRes = await client.query<{ payment_id: string }>(
        `SELECT payment_id FROM payments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [ord.order_id],
      );
      if (!payRes.rows[0]) {
        throw new NotFoundError("PAYMENT_NOT_FOUND", "Không tìm thấy phiên thanh toán VietQR.");
      }

      await client.query(
        `UPDATE payments
         SET gateway = 'VIETQR', status = 'Success', gateway_txn_id = $2,
             raw_ipn_payload = $3, paid_at = NOW(), updated_at = NOW()
         WHERE payment_id = $1`,
        [payRes.rows[0].payment_id, gatewayTxnId, JSON.stringify(input.rawPayload || input)],
      );

      await client.query(
        `UPDATE orders SET status = 'Approved', approval_actor = 'VIETQR_AUTO', updated_at = NOW()
         WHERE order_id = $1 AND status = 'PendingPayment'`,
        [ord.order_id],
      );

      await client.query(
        `DELETE FROM cart_items ci
         USING carts c
         WHERE ci.cart_id = c.cart_id
           AND c.user_id = $1
           AND EXISTS (
             SELECT 1 FROM order_items oi
             WHERE oi.order_id = $2
               AND oi.variant_id = ci.variant_id
               AND oi.garment_key = ci.garment_key
               AND oi.fabric_key = ci.fabric_key
               AND oi.gender_fit = ci.gender_fit
               AND oi.print_side = ci.print_side
           )`,
        [ord.user_id, ord.order_id],
      );

      await client.query(
        `INSERT INTO notifications (
           order_id, recipient_id, channel, template_code, recipient_masked, payload_summary, status, sent_at
         ) VALUES ($1, $2, 'IN_APP', 'PAYMENT_VIETQR_CONFIRMED', 'system@teecraft.vn', $3, 'Sent', NOW())`,
        [
          ord.order_id,
          ord.user_id,
          JSON.stringify({
            orderCode: ord.order_code,
            transferAmount: receivedAmount,
            bankGateway: input.bankGateway || "Vietcombank",
            message: `Đã nhận chuyển khoản VietQR cho đơn ${ord.order_code} (${receivedAmount.toLocaleString("vi-VN")}đ).`,
          }),
        ],
      );

      return {
        accepted: true,
        duplicate: false,
        action: "CONFIRMED_BY_VIETQR_WEBHOOK",
        orderId: ord.order_id,
        orderCode: ord.order_code,
        emitApproved: true,
        shippingAddressRef: ord.shipping_address_ref,
      };
    });

    if (txOut.emitApproved) {
      eventBus.emit("order.approved", {
        orderId: txOut.orderId,
        orderCode: txOut.orderCode,
        shippingAddressRef: txOut.shippingAddressRef,
      });
    }

    return txOut;
  }

  /** Auto-cancel unpaid PendingPayment orders past TTL and restore variant inventory atomically. */
  async expireUnpaidPendingOrders(ttlMinutes = env.pendingOrderTtlMinutes) {
    return withTransaction(async (client) => {
      const expiredRes = await client.query<{
        order_id: string;
        order_code: string;
        user_id: string;
      }>(
        `SELECT o.order_id, o.order_code, o.user_id
         FROM orders o
         WHERE o.status = 'PendingPayment'
           AND o.created_at <= NOW() - make_interval(mins => $1::int)
           AND NOT EXISTS (
             SELECT 1 FROM payments p
             WHERE p.order_id = o.order_id
               AND (p.status IN ('Success', 'Timeout') OR p.gateway = 'COD')
           )
         ORDER BY o.created_at ASC
         LIMIT 50
         FOR UPDATE OF o SKIP LOCKED`,
        [Math.max(1, Math.floor(ttlMinutes))],
      );

      const canceledOrderCodes: string[] = [];
      for (const ord of expiredRes.rows) {
        const itemsRes = await client.query<{ variant_id: string | null; quantity: number }>(
          `SELECT variant_id, quantity FROM order_items WHERE order_id = $1`,
          [ord.order_id],
        );
        for (const it of itemsRes.rows) {
          if (it.variant_id && it.quantity > 0) {
            await client.query(
              `UPDATE product_variants SET stock = stock + $2 WHERE variant_id = $1`,
              [it.variant_id, it.quantity],
            );
          }
        }

        await client.query(
          `UPDATE payments SET status = 'Failed', updated_at = NOW()
           WHERE order_id = $1 AND status = 'Pending'`,
          [ord.order_id],
        );

        await client.query(
          `UPDATE orders SET status = 'Canceled', approval_actor = 'SYSTEM_EXPIRED', updated_at = NOW()
           WHERE order_id = $1`,
          [ord.order_id],
        );

        await client.query(
          `INSERT INTO notifications (
             order_id, recipient_id, channel, template_code, recipient_masked, payload_summary, status, sent_at
           ) VALUES ($1, $2, 'IN_APP', 'ORDER_EXPIRED_UNPAID', 'system@teecraft.vn', $3, 'Sent', NOW())`,
          [
            ord.order_id,
            ord.user_id,
            JSON.stringify({
              orderCode: ord.order_code,
              message: `Đơn ${ord.order_code} đã tự động hủy do quá thời hạn thanh toán và hoàn lại tồn kho.`,
            }),
          ],
        );
        canceledOrderCodes.push(ord.order_code);
      }

      return {
        canceledCount: canceledOrderCodes.length,
        canceledOrderCodes,
      };
    });
  }
}
