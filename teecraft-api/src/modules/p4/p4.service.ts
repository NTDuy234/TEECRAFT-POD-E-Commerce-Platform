import crypto from "node:crypto";
import { env } from "../../config/env.js";
import {
  generateOtp6,
  hmacSha256Hex,
  maskEmail,
  maskPhone,
  safeCompareHex,
  sha256Hex,
} from "../../infra/crypto.js";
import { query, withTransaction, withUnitOfWork } from "../../infra/db.js";
import { sendMail } from "../../infra/mail.js";
import { getSignedPrivateUrl, objectExistsInPrivateBucket, uploadPrivateObject } from "../../infra/minio.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  GoneError,
  LockedError,
  NotFoundError,
  UnauthorizedError,
  UnprocessableError,
} from "../../shared/errors.js";
import { eventBus } from "../../shared/event-bus.js";
import type {
  IOrderAfterSalesPort,
  IOrderProductionStatusPort,
  IOrderReprintPort,
  IOrderRevokePort,
  IPaymentRefundPort,
} from "../../shared/ports.js";
import { GARMENT_WHOLESALE_COSTS, normalizeGarmentKey } from "../p2/garment-pricing.js";
import { ThreePlAdapterRegistry } from "./threepl-adapter.js";

const RETURN_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_PAYOUT_THRESHOLD = 200000;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidEvidenceMagicBytes(buf: Buffer): { valid: boolean; detectedType?: "IMAGE" | "VIDEO" } {
  if (buf.length < 12) return { valid: false };
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { valid: true, detectedType: "IMAGE" };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { valid: true, detectedType: "IMAGE" };
  }
  // WEBP: RIFF....WEBP
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return { valid: true, detectedType: "IMAGE" };
  }
  // GIF: GIF87a / GIF89a
  if (buf.subarray(0, 4).toString("ascii") === "GIF8") {
    return { valid: true, detectedType: "IMAGE" };
  }
  // MP4 / MOV: ....ftyp
  if (buf.subarray(4, 8).toString("ascii") === "ftyp") {
    return { valid: true, detectedType: "VIDEO" };
  }
  return { valid: false };
}

export class P4AfterSalesService {
  private readonly threePlRegistry = new ThreePlAdapterRegistry();

  constructor(
    private readonly revokePort: IOrderRevokePort,
    private readonly orderProductionPort: IOrderProductionStatusPort,
    private readonly afterSalesPort: IOrderAfterSalesPort,
    private readonly paymentRefundPort: IPaymentRefundPort,
    private readonly reprintPort?: IOrderReprintPort,
  ) {
    // Automatically create 3PL shipment when factory marks production order Packed (UC-F04)
    eventBus.on("production.order.packed", async ({ productionOrderId, orderId }) => {
      try {
        await this.createShipmentForPackedOrder(orderId, productionOrderId);
      } catch (err) {
        console.error(`[P4] Failed to create 3PL shipment for order ${orderId}:`, err);
      }
    });
  }

  /** UC-F04: Create Shipment on Packed event with Insured Value rule (total > 4 * shipping_fee). */
  async createShipmentForPackedOrder(orderId: string, productionOrderId: string) {
    const existing = await query<{ shipment_id: string; tracking_number: string }>(
      `SELECT shipment_id, tracking_number FROM shipments WHERE production_order_id = $1 LIMIT 1`,
      [productionOrderId],
    );
    if (existing.rows[0]) {
      return {
        shipmentId: existing.rows[0].shipment_id,
        trackingNumber: existing.rows[0].tracking_number,
        duplicate: true,
      };
    }

    const orderRes = await query<{
      order_id: string;
      order_code: string;
      user_id: string;
      customer_email: string;
      total_amount: string;
      shipping_fee: string;
      shipping_address_snapshot: Record<string, unknown>;
    }>(
      `SELECT o.order_id, o.order_code, o.user_id, u.email AS customer_email,
              o.total_amount, o.shipping_fee, o.shipping_address_snapshot
       FROM orders o JOIN users u ON u.user_id = o.user_id
       WHERE o.order_id = $1`,
      [orderId],
    );
    const ord = orderRes.rows[0];
    if (!ord) throw new NotFoundError("ORDER_NOT_FOUND", `Không tìm thấy đơn ${orderId}.`);

    const itemsRes = await query<{ partner_sku: string; quantity: number }>(
      `SELECT partner_sku, quantity FROM production_items WHERE production_order_id = $1`,
      [productionOrderId],
    );

    const totalAmount = Number(ord.total_amount);
    const shippingFee = Number(ord.shipping_fee);
    // UC-F04 Insured Value rule: total > 4 * shipping_fee
    const insuredValue = totalAmount > 4 * Math.max(shippingFee, 1) ? totalAmount : 0;

    const carrierCode = env.threeplDefaultCarrier;
    const adapter = this.threePlRegistry.get(carrierCode);
    const created = await adapter.createShipment({
      orderId,
      orderCode: ord.order_code,
      shippingAddressSnapshot: ord.shipping_address_snapshot,
      insuredValue,
      items: itemsRes.rows.map((i) => ({ sku: i.partner_sku, quantity: i.quantity })),
    });

    const shipmentId = await withTransaction(async (client) => {
      const shRes = await client.query<{ shipment_id: string }>(
        `INSERT INTO shipments (
           order_id, production_order_id, carrier_code, tracking_number, tracking_url,
           status, insured_value, shipped_at
         ) VALUES ($1, $2, $3, $4, $5, 'Created', $6, NOW())
         RETURNING shipment_id`,
        [
          orderId,
          productionOrderId,
          adapter.carrierCode,
          created.trackingNumber,
          created.trackingUrl,
          insuredValue,
        ],
      );
      const shId = shRes.rows[0].shipment_id;

      await client.query(
        `INSERT INTO tracking_history (
           shipment_id, from_status, to_status, source, location, description, raw_payload
         ) VALUES ($1, NULL, 'Created', 'SYSTEM', 'Kho xưởng đối tác', $2, $3::jsonb)`,
        [
          shId,
          `Tạo vận đơn 3PL ${created.trackingNumber}${insuredValue > 0 ? ` (Bảo hiểm ${insuredValue.toLocaleString("vi-VN")}đ)` : ""}.`,
          JSON.stringify({ trackingNumber: created.trackingNumber, insuredValue }),
        ],
      );

      await client.query(
        `INSERT INTO notifications (
           order_id, recipient_id, channel, template_code, recipient_masked, payload_summary, status, sent_at
         ) VALUES ($1, $2, 'EMAIL', 'SHIPMENT_CREATED', $3, $4::jsonb, 'Sent', NOW())`,
        [
          orderId,
          ord.user_id,
          maskEmail(ord.customer_email),
          JSON.stringify({
            orderCode: ord.order_code,
            trackingNumber: created.trackingNumber,
            trackingUrl: created.trackingUrl,
          }),
        ],
      );

      return shId;
    });

    await this.afterSalesPort.syncAfterSalesStatus(orderId, "Shipping");

    return {
      shipmentId,
      trackingNumber: created.trackingNumber,
      trackingUrl: created.trackingUrl,
      insuredValue,
      duplicate: false,
    };
  }

  /** UC-F04: Handle 3PL Webhook Callback (HMAC + Timestamp <=300s + Idempotent event_id + G4 3x Fail + Delivered Escrow). */
  async handle3plCallback(params: {
    headers: { eventId?: string; timestamp?: string; signature?: string };
    rawBody: string;
    payload: Record<string, unknown>;
  }) {
    const eventId = params.headers.eventId?.trim();
    const tsHeader = params.headers.timestamp?.trim();
    const sigHeader = params.headers.signature?.trim();

    if (!eventId || !tsHeader || !sigHeader) {
      throw new UnauthorizedError("MISSING_WEBHOOK_HEADERS", "Thiếu header xác thực 3PL callback.");
    }

    const tsSec = Number(tsHeader);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(tsSec) || Math.abs(nowSec - tsSec) > 300) {
      throw new UnauthorizedError("WEBHOOK_TIMESTAMP_EXPIRED", "Timestamp webhook 3PL hết hạn (>300s).");
    }

    const expectedSig = hmacSha256Hex(env.threeplWebhookSecret, `${tsHeader}.${params.rawBody}`);
    const cleanSig = sigHeader.replace(/^sha256=/i, "").toLowerCase();
    if (!safeCompareHex(cleanSig, expectedSig.toLowerCase())) {
      throw new UnauthorizedError("INVALID_WEBHOOK_SIGNATURE", "Chữ ký HMAC-SHA256 3PL không hợp lệ.");
    }

    // Deduplicate on tracking_history.event_id (NFR-P4-01)
    const dup = await query<{ tracking_history_id: string }>(
      `SELECT tracking_history_id FROM tracking_history WHERE event_id = $1 LIMIT 1`,
      [eventId],
    );
    if (dup.rows[0]) {
      return { accepted: true, duplicate: true, eventId };
    }

    const trackingNumber =
      typeof params.payload.tracking_number === "string" ? params.payload.tracking_number : undefined;
    const rawOrderIdInput =
      typeof params.payload.order_id === "string" ? params.payload.order_id.trim() : "";
    const orderIdInput = UUID_REGEX.test(rawOrderIdInput) ? rawOrderIdInput : undefined;
    const nextStatus = typeof params.payload.status === "string" ? params.payload.status : "";

    if (!["PickedUp", "InTransit", "Delivered", "DeliveryFailed"].includes(nextStatus)) {
      throw new BadRequestError("INVALID_3PL_STATUS", `Trạng thái 3PL ${nextStatus} không hợp lệ.`);
    }

    const shRes = await query<{
      shipment_id: string;
      order_id: string;
      order_code: string;
      user_id: string;
      customer_email: string;
      status: string;
      failed_attempts: number;
    }>(
      `SELECT s.shipment_id, s.order_id, o.order_code, o.user_id, u.email AS customer_email,
              s.status, s.failed_attempts
       FROM shipments s
       JOIN orders o ON o.order_id = s.order_id
       JOIN users u ON u.user_id = o.user_id
       WHERE ($1::text IS NOT NULL AND s.tracking_number = $1)
          OR ($2::uuid IS NOT NULL AND s.order_id = $2::uuid)
       ORDER BY s.created_at DESC
       LIMIT 1`,
      [trackingNumber || null, orderIdInput || null],
    );
    const sh = shRes.rows[0];
    if (!sh) throw new NotFoundError("SHIPMENT_NOT_FOUND", "Không tìm thấy vận đơn tương ứng.");

    const SHIPMENT_RANK: Record<string, number> = {
      Created: 0,
      PickedUp: 1,
      InTransit: 2,
      DeliveryFailed: 2,
      Delivered: 3,
    };
    const curRank = SHIPMENT_RANK[sh.status] ?? 0;
    const nextRank = SHIPMENT_RANK[nextStatus] ?? 0;
    const validDeliveryRetry = sh.status === "DeliveryFailed" && nextStatus === "InTransit";
    if (
      sh.status === "Delivered" ||
      nextRank < curRank ||
      (nextRank === curRank && nextStatus !== "DeliveryFailed" && !validDeliveryRetry)
    ) {
      return {
        accepted: true,
        ignored: true,
        reason: "STALE_OR_ALREADY_DELIVERED",
        currentStatus: sh.status,
      };
    }

    const location = typeof params.payload.location === "string" ? params.payload.location : "Trung tâm khai thác 3PL";
    const description =
      typeof params.payload.description === "string"
        ? params.payload.description
        : `3PL cập nhật trạng thái: ${nextStatus}`;

    let alertG4Triggered = false;
    let newFailedAttempts = sh.failed_attempts;

    await withTransaction(async (client) => {
      if (nextStatus === "DeliveryFailed") {
        newFailedAttempts = Math.min(sh.failed_attempts + 1, 3);
        await client.query(
          `UPDATE shipments
           SET status = 'DeliveryFailed', failed_attempts = $2, last_fail_reason = $3,
               next_retry_at = NOW() + interval '1 day', updated_at = NOW()
           WHERE shipment_id = $1`,
          [sh.shipment_id, newFailedAttempts, description],
        );

        if (newFailedAttempts >= 3) {
          alertG4Triggered = true;
          await client.query(
            `INSERT INTO notifications (
               order_id, recipient_id, channel, template_code, recipient_masked, payload_summary, status, sent_at
             ) VALUES ($1, $2, 'IN_APP', 'OPS_3PL_FAILED_3X_G4', $3, $4::jsonb, 'Sent', NOW())`,
            [
              sh.order_id,
              sh.user_id,
              maskEmail(sh.customer_email),
              JSON.stringify({
                orderCode: sh.order_code,
                failedAttempts: newFailedAttempts,
                alert: "G4: Giao thất bại >= 3 lần. Đề xuất Ops liên hệ khách hoặc hủy/giao lại (Reship).",
              }),
            ],
          );
        }
      } else if (nextStatus === "Delivered") {
        await client.query(
          `UPDATE shipments
           SET status = 'Delivered', delivered_at = NOW(), updated_at = NOW()
           WHERE shipment_id = $1`,
          [sh.shipment_id],
        );
        // Settle COD payment as collected upon 3PL delivery confirmation
        await client.query(
          `UPDATE payments
           SET status = 'Success',
               paid_at = COALESCE(paid_at, NOW()),
               gateway_txn_id = COALESCE(gateway_txn_id, 'COD_' || $2),
               updated_at = NOW()
           WHERE order_id = $1 AND gateway = 'COD' AND status = 'Pending'`,
          [sh.order_id, sh.order_code],
        );
      } else {
        await client.query(
          `UPDATE shipments SET status = $2, updated_at = NOW() WHERE shipment_id = $1`,
          [sh.shipment_id, nextStatus],
        );
      }

      await client.query(
        `INSERT INTO tracking_history (
           shipment_id, from_status, to_status, source, event_id, location, description, raw_payload
         ) VALUES ($1, $2, $3, '3PL_WEBHOOK', $4, $5, $6, $7::jsonb)`,
        [
          sh.shipment_id,
          sh.status,
          nextStatus,
          eventId,
          location,
          description,
          JSON.stringify(params.payload || {}),
        ],
      );
    });

    if (nextStatus === "Delivered") {
      await this.afterSalesPort.syncAfterSalesStatus(sh.order_id, "Completed");
      await this.recordInitial4PartyLedgerOnDelivered(sh.order_id);
      await sendMail({
        to: sh.customer_email,
        subject: `[TeeCraft] Đơn ${sh.order_code} đã giao thành công`,
        text: `Đơn hàng ${sh.order_code} của bạn đã được giao thành công. Bạn có 7 ngày để gửi yêu cầu đổi/trả nếu sản phẩm có lỗi từ nhà sản xuất.`,
      });
    }

    return {
      accepted: true,
      duplicate: false,
      shipmentId: sh.shipment_id,
      fromStatus: sh.status,
      toStatus: nextStatus,
      failedAttempts: newFailedAttempts,
      alertG4Triggered,
    };
  }

  /** UC-F04 + UC-F09: Record immutable 4-party financial ledger entries upon Delivered (with Designer Royalty ON_HOLD T+7). */
  private async recordInitial4PartyLedgerOnDelivered(orderId: string) {
    const exists = await query<{ ledger_entry_id: string }>(
      `SELECT ledger_entry_id FROM financial_ledger_entries
       WHERE order_id = $1 AND entry_type = 'ORDER_REVENUE' LIMIT 1`,
      [orderId],
    );
    if (exists.rows[0]) return;

    const orderMeta = await query<{
      order_id: string;
      total_amount: string;
      subtotal: string;
      shipping_fee: string;
      partner_id: string | null;
      payment_gateway: string | null;
    }>(
      `SELECT o.order_id, o.total_amount, o.subtotal, o.shipping_fee, po.partner_id,
              (SELECT p.gateway FROM payments p WHERE p.order_id = o.order_id AND p.status = 'Success' ORDER BY p.created_at DESC LIMIT 1) AS payment_gateway
       FROM orders o
       LEFT JOIN LATERAL (
         SELECT partner_id FROM production_orders WHERE order_id = o.order_id ORDER BY created_at DESC LIMIT 1
       ) po ON TRUE
       WHERE o.order_id = $1`,
      [orderId],
    );
    const ord = orderMeta.rows[0];
    if (!ord) return;

    const itemBreakdown = await query<{
      designer_id: string | null;
      garment_key: string | null;
      quantity: number;
      item_revenue: string;
      factory_cost: string;
    }>(
      `SELECT d.designer_id,
              oi.garment_key,
              oi.quantity,
              (oi.unit_price * oi.quantity)::text AS item_revenue,
              (COALESCE(bp_g.base_cost, bp.base_cost, 140000) * oi.quantity)::text AS factory_cost
       FROM order_items oi
       LEFT JOIN product_variants pv ON pv.variant_id = oi.variant_id
       LEFT JOIN blank_products bp ON bp.blank_product_id = pv.blank_product_id
       LEFT JOIN LATERAL (
         SELECT base_cost
         FROM blank_products
         WHERE garment_key = oi.garment_key
         ORDER BY base_cost DESC
         LIMIT 1
       ) bp_g ON TRUE
       LEFT JOIN design_versions dv ON dv.version_id = oi.design_version_id
       LEFT JOIN designs d ON d.design_id = dv.design_id
       WHERE oi.order_id = $1`,
      [orderId],
    );

    const totalAmount = Number(ord.total_amount);
    const shippingFee = Number(ord.shipping_fee);
    const actualCarrierFee = shippingFee > 0 ? shippingFee : 30000;
    const isCodOrder = (ord.payment_gateway || "").toUpperCase() === "COD";
    const gatewayFee = isCodOrder ? 0 : Math.max(1000, Math.round(totalAmount * 0.015));

    let totalFactoryCost = 0;
    let totalRoyalty = 0;
    const royaltyByDesigner = new Map<string, number>();

    for (const row of itemBreakdown.rows) {
      const gKey = normalizeGarmentKey(row.garment_key);
      const fallbackCost = (GARMENT_WHOLESALE_COSTS[gKey] || 140000) * Number(row.quantity || 1);
      const fCost = Number(row.factory_cost || fallbackCost);
      totalFactoryCost += fCost;
      if (row.designer_id) {
        const royalty = Math.max(1000, Math.round(Number(row.item_revenue) * 0.15));
        totalRoyalty += royalty;
        royaltyByDesigner.set(row.designer_id, (royaltyByDesigner.get(row.designer_id) || 0) + royalty);
      }
    }
    const designerRoyalties = Array.from(royaltyByDesigner.entries()).map(([designerId, amount]) => ({
      designerId,
      amount,
    }));

    if (totalFactoryCost <= 0) {
      totalFactoryCost = Math.max(1000, Math.round(Number(ord.subtotal) * 0.45));
    }

    await withTransaction(async (client) => {
      await client.query(
        `INSERT INTO financial_ledger_entries (
           order_id, party_type, entry_type, direction, amount, settlement_status, note
         ) VALUES ($1, 'PLATFORM', 'ORDER_REVENUE', 'CREDIT', $2, 'SETTLED', 'Doanh thu đơn hàng giao thành công')`,
        [orderId, totalAmount],
      );

      await client.query(
        `INSERT INTO financial_ledger_entries (
           order_id, party_type, party_id, entry_type, direction, amount, settlement_status, note
         ) VALUES ($1, 'FACTORY', $2, 'FACTORY_COST', 'CREDIT', $3, 'AVAILABLE', 'Chi phí phôi & gia công in xưởng')`,
        [orderId, ord.partner_id, totalFactoryCost],
      );

      await client.query(
        `INSERT INTO financial_ledger_entries (
           order_id, party_type, entry_type, direction, amount, settlement_status, note
         ) VALUES ($1, 'CARRIER', 'CARRIER_FEE', 'CREDIT', $2, 'AVAILABLE', $3)`,
        [
          orderId,
          actualCarrierFee,
          shippingFee > 0 ? "Phí vận chuyển 3PL" : "Phí vận chuyển 3PL (Shop bù Freeship)",
        ],
      );

      if (gatewayFee > 0) {
        await client.query(
          `INSERT INTO financial_ledger_entries (
             order_id, party_type, entry_type, direction, amount, settlement_status, note
           ) VALUES ($1, 'PLATFORM', 'GATEWAY_FEE', 'DEBIT', $2, 'SETTLED', 'Phí cổng thanh toán (~1.5%)')`,
          [orderId, gatewayFee],
        );
      }

      for (const dr of designerRoyalties) {
        await client.query(
          `INSERT INTO financial_ledger_entries (
             order_id, party_type, party_id, entry_type, direction, amount,
             hold_until, settlement_status, note
           ) VALUES ($1, 'DESIGNER', $2, 'DESIGNER_ROYALTY', 'CREDIT', $3, NOW() + interval '7 days', 'ON_HOLD', 'Hoa hồng thiết kế giữ Escrow T+7 ngày')`,
          [orderId, dr.designerId, dr.amount],
        );
      }

      const margin = totalAmount - totalFactoryCost - actualCarrierFee - gatewayFee - totalRoyalty;
      if (margin > 0) {
        await client.query(
          `INSERT INTO financial_ledger_entries (
             order_id, party_type, entry_type, direction, amount, settlement_status, note
           ) VALUES ($1, 'PLATFORM', 'PLATFORM_MARGIN', 'CREDIT', $2, 'AVAILABLE', 'Biên lợi nhuận nền tảng')`,
          [orderId, margin],
        );
      }
    });
  }

  /** UC-C06: Request 6-digit OTP (5m validity, SMTP to Mailpit, never return raw OTP). */
  async requestTrackingOtp(orderCode: string, email: string) {
    const cleanCode = orderCode.trim();
    const cleanEmail = email.trim();
    if (!cleanCode || !cleanEmail) {
      throw new BadRequestError("MISSING_PARAMS", "Vui lòng nhập đầy đủ mã đơn và email đặt hàng.");
    }

    const orderRes = await query<{ order_id: string; order_code: string; user_id: string }>(
      `SELECT o.order_id, o.order_code, o.user_id
       FROM orders o JOIN users u ON u.user_id = o.user_id
       WHERE UPPER(o.order_code) = UPPER($1)
         AND (
           LOWER(u.email) = LOWER($2)
           OR LOWER(COALESCE(o.shipping_address_snapshot->>'email', '')) = LOWER($2)
         )
       LIMIT 1`,
      [cleanCode, cleanEmail],
    );
    const ord = orderRes.rows[0];
    if (!ord) {
      throw new NotFoundError("ORDER_NOT_FOUND", "Không tìm thấy đơn hàng khớp với email đã nhập.");
    }

    const latestReq = await query<{
      tracking_request_id: string;
      status: string;
      locked_until: string | null;
      resend_count: number;
    }>(
      `SELECT tracking_request_id, status, locked_until, resend_count
       FROM tracking_requests
       WHERE order_id = $1 AND LOWER(email) = LOWER($2)
       ORDER BY created_at DESC LIMIT 1`,
      [ord.order_id, cleanEmail],
    );
    if (
      latestReq.rows[0]?.status === "Locked" &&
      latestReq.rows[0].locked_until &&
      new Date(latestReq.rows[0].locked_until).getTime() > Date.now()
    ) {
      throw new LockedError(
        "OTP_LOCKED",
        "Tra cứu đang bị khóa 15 phút do nhập sai OTP quá 5 lần.",
        { lockedUntil: latestReq.rows[0].locked_until },
      );
    }

    const otp = generateOtp6();
    const otpHash = sha256Hex(otp);

    await query(
      `INSERT INTO tracking_requests (
         order_id, email, otp_hash, status, resend_count, expires_at, failed_attempts
       ) VALUES ($1, $2, $3, 'OTPSent', $4, NOW() + interval '5 minutes', 0)`,
      [ord.order_id, cleanEmail.toLowerCase(), otpHash, (latestReq.rows[0]?.resend_count || 0) + 1],
    );

    const mailRes = await sendMail({
      to: cleanEmail,
      subject: `[TeeCraft] Mã OTP tra cứu đơn ${ord.order_code}`,
      text: `Mã OTP xác thực tra cứu đơn hàng ${ord.order_code} của bạn là: ${otp}. Mã có hiệu lực trong 5 phút.`,
      html: `<p>Mã OTP xác thực tra cứu đơn hàng <strong>${ord.order_code}</strong> là: <strong style="font-size:20px">${otp}</strong></p><p>Mã có hiệu lực trong 5 phút.</p>`,
    });

    await query(
      `INSERT INTO notifications (
         order_id, recipient_id, channel, template_code, recipient_masked, payload_summary, status, error_message, sent_at
       ) VALUES ($1, $2, 'EMAIL', 'TRACKING_OTP', $3, $4::jsonb, $5, $6, NOW())`,
      [
        ord.order_id,
        ord.user_id,
        maskEmail(cleanEmail),
        JSON.stringify({ orderCode: ord.order_code, ttlMinutes: 5 }),
        mailRes.delivered ? "Sent" : "Failed",
        mailRes.error || null,
      ],
    );

    return {
      sent: true,
      orderCode: ord.order_code,
      maskedEmail: maskEmail(cleanEmail),
      expiresInSeconds: 300,
    };
  }

  /** UC-C06: Verify OTP (5m expiry, 5 wrong attempts -> Locked 15m HTTP 423) & return merged P3+P4 timeline. */
  async verifyTrackingOtp(orderCode: string, email: string, otp: string) {
    const cleanCode = orderCode.trim();
    const cleanEmail = email.trim();
    const cleanOtp = otp.trim();

    const { rows } = await query<{
      tracking_request_id: string;
      order_id: string;
      otp_hash: string;
      status: string;
      expires_at: string;
      failed_attempts: number;
      locked_until: string | null;
    }>(
      `SELECT tr.tracking_request_id, tr.order_id, tr.otp_hash, tr.status,
              tr.expires_at, tr.failed_attempts, tr.locked_until
       FROM tracking_requests tr
       JOIN orders o ON o.order_id = tr.order_id
       WHERE UPPER(o.order_code) = UPPER($1) AND LOWER(tr.email) = LOWER($2)
       ORDER BY tr.created_at DESC
       LIMIT 1`,
      [cleanCode, cleanEmail],
    );

    const reqRow = rows[0];
    if (!reqRow) {
      throw new NotFoundError("OTP_REQUEST_NOT_FOUND", "Chưa có yêu cầu OTP cho đơn hàng này.");
    }

    if (
      reqRow.status === "Locked" &&
      reqRow.locked_until &&
      new Date(reqRow.locked_until).getTime() > Date.now()
    ) {
      throw new LockedError(
        "OTP_LOCKED",
        "Bạn đã nhập sai OTP quá 5 lần. Tài khoản tra cứu tạm khóa 15 phút.",
        { lockedUntil: reqRow.locked_until },
      );
    }

    if (new Date(reqRow.expires_at).getTime() < Date.now()) {
      throw new GoneError("OTP_EXPIRED", "Mã OTP đã hết hạn (5 phút). Vui lòng gửi lại mã mới.");
    }

    const inputHash = sha256Hex(cleanOtp);
    if (!safeCompareHex(inputHash, reqRow.otp_hash)) {
      const nextFails = Math.min(reqRow.failed_attempts + 1, 5);
      if (nextFails >= 5) {
        const lockedUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
        await query(
          `UPDATE tracking_requests
           SET failed_attempts = 5, status = 'Locked', locked_until = $2
           WHERE tracking_request_id = $1`,
          [reqRow.tracking_request_id, lockedUntil],
        );
        throw new LockedError(
          "OTP_LOCKED",
          "Nhập sai OTP 5 lần liên tiếp. Đã khóa tra cứu trong 15 phút.",
          { lockedUntil },
        );
      }

      await query(
        `UPDATE tracking_requests SET failed_attempts = $2 WHERE tracking_request_id = $1`,
        [reqRow.tracking_request_id, nextFails],
      );
      throw new UnauthorizedError(
        "INVALID_OTP",
        `Mã OTP không đúng. Bạn còn ${5 - nextFails} lần thử.`,
      );
    }

    await query(
      `UPDATE tracking_requests SET status = 'Verified', verified_at = NOW() WHERE tracking_request_id = $1`,
      [reqRow.tracking_request_id],
    );

    const timeline = await this.getMergedTimeline(reqRow.order_id);
    return { verified: true, ...timeline };
  }

  /** UC-C06: Fast <= 2s merged P3 + P4 tracking timeline with masked PII & owner/staff RBAC. */
  async getMergedTimeline(orderId: string, actor?: { userId: string; role: string }) {
    if (!UUID_REGEX.test(orderId)) {
      throw new BadRequestError("INVALID_ORDER_ID", "Mã định danh đơn hàng không hợp lệ.");
    }
    const orderRes = await query<{
      order_id: string;
      user_id: string;
      order_code: string;
      status: string;
      total_amount: string;
      shipping_fee: string;
      shipping_address_snapshot: Record<string, unknown>;
      created_at: string;
    }>(
      `SELECT order_id, user_id, order_code, status, total_amount, shipping_fee, shipping_address_snapshot, created_at
       FROM orders WHERE order_id = $1`,
      [orderId],
    );
    const ord = orderRes.rows[0];
    if (!ord) throw new NotFoundError("ORDER_NOT_FOUND", "Không tìm thấy đơn hàng.");

    if (actor && ord.user_id !== actor.userId && !["ADMIN", "OPS", "REVIEWER"].includes(actor.role)) {
      throw new ForbiddenError("NOT_ORDER_OWNER", "Bạn không có quyền xem tiến trình đơn hàng này.");
    }

    const itemsRes = await query(
      `SELECT order_item_id, title_snapshot, sku_snapshot, size_snapshot, color_snapshot,
              garment_key, fabric_key, gender_fit, print_side, blank_style_snapshot,
              unit_price, quantity
       FROM order_items WHERE order_id = $1`,
      [orderId],
    );

    const poRes = await query<{
      production_order_id: string;
      status: string;
      partner_order_id: string | null;
      packed_at: string | null;
      partner_code: string;
    }>(
      `SELECT po.production_order_id, po.status, po.partner_order_id, po.packed_at, p.code AS partner_code
       FROM production_orders po JOIN partners p ON p.partner_id = po.partner_id
       WHERE po.order_id = $1
       ORDER BY po.created_at DESC LIMIT 1`,
      [orderId],
    );

    const p3EventsRes = poRes.rows[0]
      ? await query<{ to_status: string; note: string | null; created_at: string }>(
          `SELECT to_status, note, created_at
           FROM production_status_history WHERE production_order_id = $1 ORDER BY created_at ASC`,
          [poRes.rows[0].production_order_id],
        )
      : { rows: [] };

    const shRes = await query<{
      shipment_id: string;
      carrier_code: string;
      tracking_number: string;
      tracking_url: string | null;
      status: string;
      failed_attempts: number;
      insured_value: string;
      shipped_at: string | null;
      delivered_at: string | null;
    }>(
      `SELECT shipment_id, carrier_code, tracking_number, tracking_url, status,
              failed_attempts, insured_value, shipped_at, delivered_at
       FROM shipments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [orderId],
    );

    const p4EventsRes = shRes.rows[0]
      ? await query<{ to_status: string; location: string | null; description: string | null; occurred_at: string }>(
          `SELECT to_status, location, description, occurred_at
           FROM tracking_history WHERE shipment_id = $1 ORDER BY occurred_at ASC`,
          [shRes.rows[0].shipment_id],
        )
      : { rows: [] };

    const timeline = [
      {
        stage: "ORDER",
        status: "Created",
        title: `Tạo đơn hàng ${ord.order_code}`,
        at: ord.created_at,
      },
      ...p3EventsRes.rows.map((ev) => ({
        stage: "PRODUCTION",
        status: ev.to_status,
        title: ev.note || `Sản xuất: ${ev.to_status}`,
        at: ev.created_at,
      })),
      ...p4EventsRes.rows.map((ev) => ({
        stage: "SHIPMENT",
        status: ev.to_status,
        title: `${ev.location ? `[${ev.location}] ` : ""}${ev.description || ev.to_status}`,
        at: ev.occurred_at,
      })),
    ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

    const snap = ord.shipping_address_snapshot || {};
    return {
      order: {
        orderId: ord.order_id,
        orderCode: ord.order_code,
        status: ord.status,
        totalAmount: Number(ord.total_amount),
        shippingFee: Number(ord.shipping_fee),
        createdAt: ord.created_at,
        recipientMasked: {
          fullName:
            typeof snap.recipient === "string"
              ? snap.recipient
              : typeof snap.fullName === "string"
                ? snap.fullName
                : "Khách hàng",
          phone: maskPhone(typeof snap.phone === "string" ? snap.phone : undefined),
          province: typeof snap.province === "string" ? snap.province : undefined,
        },
        items: itemsRes.rows,
      },
      production: poRes.rows[0] || null,
      shipment: shRes.rows[0] || null,
      timeline,
    };
  }

  async factoryEarnings() {
    // Attribute each posting once. A refund debit without a reprint belongs to the original job.
    const { rows } = await query(
      `SELECT job.production_order_id, o.order_code, job.is_reprint, p.name AS partner_name,
              SUM(CASE WHEN l.entry_type = 'FACTORY_COST' THEN l.amount ELSE 0 END)::text AS gross,
              SUM(CASE WHEN l.entry_type = 'FACTORY_CLAWBACK' THEN l.amount ELSE 0 END)::text AS deduction
       FROM financial_ledger_entries l
       JOIN orders o ON o.order_id = l.order_id
       JOIN LATERAL (
         SELECT po.production_order_id, po.is_reprint, po.partner_id, po.status
         FROM production_orders po
         WHERE po.order_id = l.order_id AND po.partner_id = l.party_id
           AND (po.return_request_id = l.return_request_id OR NOT po.is_reprint)
         ORDER BY po.is_reprint DESC, po.created_at DESC LIMIT 1
       ) job ON TRUE
       JOIN partners p ON p.partner_id = job.partner_id
       WHERE l.party_type = 'FACTORY' AND l.entry_type IN ('FACTORY_COST', 'FACTORY_CLAWBACK')
         AND job.status NOT IN ('FailedFinal', 'Revoked')
       GROUP BY job.production_order_id, o.order_code, job.is_reprint, p.name
       ORDER BY MAX(l.created_at) DESC, job.production_order_id`,
    );
    return rows;
  }

  async decideFactoryRevoke(orderId: string, productionId: string, actorId: string, role: string, accept: boolean) {
    return withUnitOfWork(async () => {
      const reason = await this.revokePort.decideFactoryReview(orderId, productionId, actorId, accept);
      if (!accept) return { canceled: false, productionStatus: "InProduction" };
      return this.revokeCustomerOrder(orderId, actorId, role, reason);
    });
  }

  /** UC-C07: Customer cancels order -> triggers P3 2-phase revoke & automatic P2 full refund if succeeded. */
  async revokeCustomerOrder(
    orderId: string,
    actorUserId: string,
    actorRole: string,
    reason = "CUSTOMER_CANCEL",
    requestReview = false,
  ) {
    const ordRes = await query<{
      order_id: string;
      order_code: string;
      user_id: string;
      customer_email: string;
      status: string;
      total_amount: string;
      payment_id: string | null;
    }>(
      `SELECT o.order_id, o.order_code, o.user_id, u.email AS customer_email, o.status, o.total_amount,
              (SELECT p.payment_id FROM payments p WHERE p.order_id = o.order_id AND p.status = 'Success' ORDER BY p.created_at DESC LIMIT 1) AS payment_id
       FROM orders o JOIN users u ON u.user_id = o.user_id
       WHERE o.order_id = $1`,
      [orderId],
    );
    const ord = ordRes.rows[0];
    if (!ord) throw new NotFoundError("ORDER_NOT_FOUND", "Không tìm thấy đơn hàng.");

    if (ord.user_id !== actorUserId && !["ADMIN", "OPS"].includes(actorRole)) {
      throw new ForbiddenError("NOT_ORDER_OWNER", "Bạn không có quyền hủy đơn hàng này.");
    }

    if (["Canceled", "Refunded"].includes(ord.status)) {
      throw new ConflictError("ORDER_ALREADY_CANCELED", "Đơn hàng đã được hủy trước đó.");
    }
    if (["Shipping", "Completed"].includes(ord.status)) {
      throw new ConflictError("ALREADY_SHIPPED", "Đơn hàng đã bàn giao 3PL, không thể hủy.");
    }

    if (requestReview && await this.revokePort.requestFactoryReview(orderId, actorUserId, reason)) {
      return { canceled: false, pending: true, orderId, orderCode: ord.order_code };
    }
    const rev = await this.revokePort.revokeOrder(orderId, reason, actorUserId);
    if (!rev.revoked) {
      throw new ConflictError(
        "ALREADY_PRINTING",
        "Đơn đã đưa lên chuyền in tại xưởng, không thể hủy trực tiếp.",
        { productionStatus: rev.status },
      );
    }

    await this.orderProductionPort.markOrderCanceledByRevoke(orderId);

    if (!ord.payment_id) {
      await query(
        `UPDATE payments SET status = 'Failed', updated_at = NOW() WHERE order_id = $1 AND status = 'Pending'`,
        [orderId],
      );
    }

    let refundResult: Awaited<ReturnType<IPaymentRefundPort["executeRefund"]>> | null = null;
    if (ord.payment_id) {
      refundResult = await this.paymentRefundPort.executeRefund({
        returnRequestId: null,
        refundSource: "ORDER_CANCEL",
        orderId,
        paymentId: ord.payment_id,
        idempotencyKey: `cancel-refund-${orderId}`,
        refundType: "FULL",
        amount: Number(ord.total_amount),
        faultParty: "CUSTOMER",
        processedByUserId: actorUserId,
      });
      if (refundResult.status === "Succeeded") {
        await query(
          `INSERT INTO financial_ledger_entries (
             order_id, refund_id, party_type, entry_type,
             direction, amount, settlement_status, fault_party, note
           ) VALUES ($1, $2, 'CUSTOMER', 'ORDER_CANCEL_REVERSAL', 'DEBIT', $3, 'SETTLED', 'CUSTOMER', $4)`,
          [
            orderId,
            refundResult.refundId,
            Number(ord.total_amount),
            `Hoàn tiền khách hàng do hủy đơn trước khi in (${reason})`,
          ],
        );
      }
    }

    await query(
      `INSERT INTO notifications (
         order_id, recipient_id, channel, template_code, recipient_masked, payload_summary, status, sent_at
       ) VALUES ($1, $2, 'EMAIL', 'ORDER_CANCELED_REFUNDED', $3, $4::jsonb, 'Sent', NOW())`,
      [
        orderId,
        ord.user_id,
        maskEmail(ord.customer_email),
        JSON.stringify({
          orderCode: ord.order_code,
          reason,
          refunded: Boolean(refundResult?.status === "Succeeded"),
        }),
      ],
    );

    return {
      canceled: true,
      orderId,
      orderCode: ord.order_code,
      productionStatus: rev.status,
      refund: refundResult,
    };
  }

  /** UC-C08: Submit POD Return/Refund Request (strict <= 7 days after Delivered + >= 1 evidence). */
  async submitReturnRequest(params: {
    customerId: string;
    orderId: string;
    orderItemId?: string;
    reasonCode: string;
    reasonDetail: string;
    resolutionType?: "REFUND" | "REPRINT";
    files?: Array<{ originalname: string; mimetype: string; buffer: Buffer; size: number }>;
    evidenceKeys?: Array<{ fileKey: string; mediaType?: "IMAGE" | "VIDEO"; mimeType?: string; sizeBytes?: number }>;
  }) {
    const validReasons = [
      "PRINT_DEFECT",
      "WRONG_ITEM_SIZE_COLOR",
      "FABRIC_DAMAGE",
      "COPYRIGHT_TAKEDOWN",
      "BUYER_REMORSE",
      "WRONG_SIZE_BY_CUSTOMER",
    ];
    if (!validReasons.includes(params.reasonCode)) {
      throw new BadRequestError("INVALID_REASON_CODE", "Mã lý do đổi/trả không hợp lệ.");
    }
    if (!params.reasonDetail?.trim()) {
      throw new BadRequestError("REASON_DETAIL_REQUIRED", "Vui lòng mô tả chi tiết tình trạng sản phẩm.");
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.orderId)) {
      throw new BadRequestError("INVALID_ORDER_ID", "Mã đơn hàng không hợp lệ.");
    }

    const ordRes = await query<{
      order_id: string;
      order_code: string;
      user_id: string;
      status: string;
      delivered_at: string | null;
      shipment_status: string | null;
    }>(
      `SELECT o.order_id, o.order_code, o.user_id, o.status,
              s.delivered_at, s.status AS shipment_status
       FROM orders o
       LEFT JOIN shipments s ON s.order_id = o.order_id
       WHERE o.order_id = $1`,
      [params.orderId],
    );
    const ord = ordRes.rows[0];
    if (!ord) throw new NotFoundError("ORDER_NOT_FOUND", "Không tìm thấy đơn hàng.");
    if (ord.user_id !== params.customerId) {
      throw new ForbiddenError("NOT_ORDER_OWNER", "Chỉ chủ đơn hàng mới được gửi yêu cầu đổi/trả.");
    }

    if (params.reasonCode !== "COPYRIGHT_TAKEDOWN") {
      if (!ord.delivered_at && ord.status !== "Completed") {
        throw new BadRequestError("ORDER_NOT_DELIVERED", "Chỉ có thể gửi yêu cầu đổi/trả sau khi đơn đã giao thành công.");
      }
      if (ord.delivered_at) {
        const elapsedMs = Date.now() - new Date(ord.delivered_at).getTime();
        if (elapsedMs > RETURN_WINDOW_MS) {
          throw new BadRequestError(
            "RETURN_WINDOW_EXPIRED",
            "Đã quá thời hạn 7 ngày kể từ khi nhận hàng theo chính sách đổi/trả POD.",
          );
        }
      }
      const totalEvidences = (params.files?.length || 0) + (params.evidenceKeys?.length || 0);
      if (totalEvidences < 1) {
        throw new BadRequestError("EVIDENCE_REQUIRED", "Bắt buộc đính kèm ít nhất 1 ảnh hoặc video bằng chứng.");
      }
    }

    const uploadedEvidences: Array<{
      fileKey: string;
      mediaType: "IMAGE" | "VIDEO";
      mimeType: string;
      fileSizeBytes: number;
    }> = [];

    for (const file of params.files || []) {
      if (file.size <= 0 || file.size > 20 * 1024 * 1024) {
        throw new UnprocessableError("EVIDENCE_SIZE_INVALID", "File bằng chứng không được vượt quá 20MB.");
      }
      const isVideoMime = file.mimetype.startsWith("video/");
      const isImageMime = file.mimetype.startsWith("image/");
      const magicCheck = isValidEvidenceMagicBytes(file.buffer);
      if ((!isVideoMime && !isImageMime) || !magicCheck.valid) {
        throw new UnprocessableError("EVIDENCE_TYPE_INVALID", "Tệp bằng chứng không đúng định dạng ảnh (PNG/JPG/WEBP/GIF) hoặc video MP4 hợp lệ.");
      }
      const ext = file.originalname.includes(".") ? file.originalname.split(".").pop() : "bin";
      const fileKey = `returns/${params.orderId}/${crypto.randomUUID()}.${ext}`;
      await uploadPrivateObject(fileKey, file.buffer, file.mimetype);
      uploadedEvidences.push({
        fileKey,
        mediaType: magicCheck.detectedType || (isVideoMime ? "VIDEO" : "IMAGE"),
        mimeType: file.mimetype,
        fileSizeBytes: file.size,
      });
    }

    const expectedPrefix = `returns/${params.orderId}/`;
    for (const ref of params.evidenceKeys || []) {
      const cleanKey = String(ref.fileKey || "").trim();
      if (!cleanKey.startsWith(expectedPrefix) || cleanKey.includes("..")) {
        throw new BadRequestError("INVALID_EVIDENCE_KEY", "Khóa tệp bằng chứng không hợp lệ với đơn hàng này.");
      }
      const existsInStorage = await objectExistsInPrivateBucket(cleanKey);
      if (!existsInStorage) {
        throw new BadRequestError("INVALID_EVIDENCE_KEY", "Tệp bằng chứng không tồn tại trên hệ thống lưu trữ.");
      }
      uploadedEvidences.push({
        fileKey: cleanKey,
        mediaType: ref.mediaType || "IMAGE",
        mimeType: ref.mimeType || "image/png",
        fileSizeBytes: Math.min(Math.max(ref.sizeBytes || 1024, 1), 20 * 1024 * 1024),
      });
    }

    const returnRequestId = await withTransaction(async (client) => {
      const rr = await client.query<{ return_request_id: string }>(
        `INSERT INTO return_requests (
           order_id, order_item_id, customer_id, reason_code, reason_detail, resolution_type, status
         ) VALUES ($1, $2, $3, $4, $5, $6, 'Submitted')
         RETURNING return_request_id`,
        [
          params.orderId,
          params.orderItemId || null,
          params.customerId,
          params.reasonCode,
          params.reasonDetail.trim(),
          params.resolutionType || "REFUND",
        ],
      );
      const rrId = rr.rows[0].return_request_id;

      for (const ev of uploadedEvidences) {
        await client.query(
          `INSERT INTO return_evidences (
             return_request_id, file_key, media_type, mime_type, file_size_bytes
           ) VALUES ($1, $2, $3, $4, $5)`,
          [rrId, ev.fileKey, ev.mediaType, ev.mimeType, ev.fileSizeBytes],
        );
      }
      return rrId;
    });

    return {
      returnRequestId,
      orderId: params.orderId,
      status: "Submitted",
      evidenceCount: uploadedEvidences.length,
    };
  }

  /** UC-F06: Reviewer/Ops approves or rejects ReturnRequest + Fault Attribution + Refund + Clawbacks. */
  async decideReturnRequest(params: {
    returnRequestId: string;
    reviewerUserId: string;
    decision: "APPROVE" | "REJECT";
    faultParty?: "FACTORY" | "CARRIER" | "DESIGNER_TEECRAFT" | "CUSTOMER";
    resolutionType?: "REFUND" | "REPRINT";
    refundType?: "FULL" | "PARTIAL";
    refundAmount?: number;
    rejectReason?: string;
  }) {
    const rrRes = await query<{
      return_request_id: string;
      order_id: string;
      order_code: string;
      customer_id: string;
      customer_email: string;
      resolution_type: "REFUND" | "REPRINT";
      status: string;
      total_amount: string;
      payment_id: string | null;
      partner_id: string | null;
    }>(
      `SELECT rr.return_request_id, rr.order_id, o.order_code, rr.customer_id,
              u.email AS customer_email, rr.resolution_type, rr.status, o.total_amount,
              (SELECT p.payment_id FROM payments p WHERE p.order_id = o.order_id AND p.status = 'Success' ORDER BY p.created_at DESC LIMIT 1) AS payment_id,
              (SELECT po.partner_id FROM production_orders po WHERE po.order_id = o.order_id ORDER BY po.created_at DESC LIMIT 1) AS partner_id
       FROM return_requests rr
       JOIN orders o ON o.order_id = rr.order_id
       JOIN users u ON u.user_id = rr.customer_id
       WHERE rr.return_request_id = $1`,
      [params.returnRequestId],
    );
    const rr = rrRes.rows[0];
    if (!rr) throw new NotFoundError("RETURN_REQUEST_NOT_FOUND", "Không tìm thấy yêu cầu đổi/trả.");
    if (!["Submitted", "UnderReview"].includes(rr.status)) {
      throw new ConflictError("RETURN_ALREADY_DECIDED", `Yêu cầu đổi/trả đang ở trạng thái ${rr.status}.`);
    }

    if (params.decision === "REJECT") {
      if (!params.rejectReason?.trim()) {
        throw new BadRequestError("REJECT_REASON_REQUIRED", "Bắt buộc nhập lý do từ chối yêu cầu đổi/trả.");
      }
      await query(
        `UPDATE return_requests
         SET status = 'Rejected', reviewer_id = $2, reject_reason = $3,
             fault_party = $4, reviewed_at = NOW(), closed_at = NOW(), updated_at = NOW()
         WHERE return_request_id = $1`,
        [
          params.returnRequestId,
          params.reviewerUserId,
          params.rejectReason.trim(),
          params.faultParty || "CUSTOMER",
        ],
      );
      return {
        returnRequestId: params.returnRequestId,
        status: "Rejected",
        rejectReason: params.rejectReason.trim(),
      };
    }

    if (!params.faultParty) {
      throw new BadRequestError("FAULT_PARTY_REQUIRED", "Vui lòng phân định bên chịu lỗi (FACTORY, CARRIER, DESIGNER_TEECRAFT, CUSTOMER).");
    }

    const totalAmt = Number(rr.total_amount);
    const resolvedType = params.resolutionType || rr.resolution_type || "REFUND";

    // REPRINT branch: dispatch new production order WITHOUT executing a monetary refund
    if (resolvedType === "REPRINT") {
      if (!this.reprintPort) {
        throw new BadRequestError("REPRINT_UNAVAILABLE", "Chưa cấu hình cổng tạo lệnh in lại (P3).");
      }
      const reprintJob = await this.reprintPort.createAndEnqueueReprintOrder({
        orderId: rr.order_id,
        returnRequestId: rr.return_request_id,
        faultParty: params.faultParty,
      });

      const factoryCostRes = await query<{ cost_sum: string }>(
        `SELECT COALESCE(SUM(COALESCE(bp_g.base_cost, bp.base_cost, 140000) * oi.quantity), 0)::text AS cost_sum
         FROM order_items oi
         LEFT JOIN product_variants pv ON pv.variant_id = oi.variant_id
         LEFT JOIN blank_products bp ON bp.blank_product_id = pv.blank_product_id
         LEFT JOIN blank_products bp_g ON bp_g.garment_key = oi.garment_key
         WHERE oi.order_id = $1`,
        [rr.order_id],
      );
      const reprintCost = Math.max(
        1000,
        Number(factoryCostRes.rows[0]?.cost_sum || 0) || Math.round(totalAmt * 0.45),
      );

      await withTransaction(async (client) => {
        await client.query(
          `UPDATE return_requests
           SET status = 'Approved', reviewer_id = $2, fault_party = $3, resolution_type = 'REPRINT',
               reviewed_at = NOW(), closed_at = NOW(), updated_at = NOW()
           WHERE return_request_id = $1`,
          [rr.return_request_id, params.reviewerUserId, params.faultParty],
        );

        await client.query(
          `INSERT INTO financial_ledger_entries (
             order_id, return_request_id, party_type, party_id, entry_type,
             direction, amount, settlement_status, fault_party, note
           ) VALUES ($1, $2, 'FACTORY', $3, 'FACTORY_COST', 'CREDIT', $4, 'AVAILABLE', $5, 'Chi phí gia công lệnh in lại (REPRINT)')`,
          [rr.order_id, rr.return_request_id, rr.partner_id, reprintCost, params.faultParty],
        );

        if (params.faultParty === "FACTORY") {
          await client.query(
            `INSERT INTO financial_ledger_entries (
               order_id, return_request_id, party_type, party_id, entry_type,
               direction, amount, settlement_status, fault_party, note
             ) VALUES ($1, $2, 'FACTORY', $3, 'FACTORY_CLAWBACK', 'DEBIT', $4, 'AVAILABLE', 'FACTORY', 'Cấn trừ công nợ xưởng chi phí in lại do lỗi sản xuất')`,
            [rr.order_id, rr.return_request_id, rr.partner_id, reprintCost],
          );
        } else if (params.faultParty === "CARRIER") {
          await client.query(
            `INSERT INTO financial_ledger_entries (
               order_id, return_request_id, party_type, entry_type,
               direction, amount, settlement_status, fault_party, note
             ) VALUES ($1, $2, 'CARRIER', 'CARRIER_CLAIM', 'DEBIT', $3, 'AVAILABLE', 'CARRIER', 'Yêu cầu 3PL bồi hoàn chi phí in lại')`,
            [rr.order_id, rr.return_request_id, reprintCost],
          );
        }

        await client.query(
          `INSERT INTO notifications (
             order_id, recipient_id, channel, template_code, recipient_masked, payload_summary, status, sent_at
           ) VALUES ($1, $2, 'EMAIL', 'RETURN_APPROVED_REPRINT', $3, $4::jsonb, 'Sent', NOW())`,
          [
            rr.order_id,
            rr.customer_id,
            maskEmail(rr.customer_email),
            JSON.stringify({
              orderCode: rr.order_code,
              resolutionType: "REPRINT",
              productionOrderId: reprintJob.productionOrderId,
              faultParty: params.faultParty,
            }),
          ],
        );
      });

      return {
        returnRequestId: rr.return_request_id,
        status: "Approved",
        resolutionType: "REPRINT",
        faultParty: params.faultParty,
        reprint: reprintJob,
      };
    }

    if (!rr.payment_id) {
      throw new BadRequestError("PAYMENT_NOT_FOUND", "Không tìm thấy giao dịch thanh toán thành công để hoàn tiền.");
    }

    const refundType = params.refundType || "FULL";
    const amount = refundType === "FULL" ? totalAmt : Number(params.refundAmount || 0);
    if (amount <= 0 || amount > totalAmt) {
      throw new BadRequestError("INVALID_REFUND_AMOUNT", "Số tiền hoàn không hợp lệ.");
    }

    const refundRes = await this.paymentRefundPort.executeRefund({
      returnRequestId: rr.return_request_id,
      refundSource: "RETURN_REQUEST",
      orderId: rr.order_id,
      paymentId: rr.payment_id,
      idempotencyKey: `return-refund-${rr.return_request_id}`,
      refundType,
      amount,
      faultParty: params.faultParty,
      processedByUserId: params.reviewerUserId,
    });

    await withTransaction(async (client) => {
      await client.query(
        `UPDATE return_requests
         SET status = $2, reviewer_id = $3, fault_party = $4, resolution_type = $5,
             reviewed_at = NOW(), closed_at = NOW(), updated_at = NOW()
         WHERE return_request_id = $1`,
        [
          rr.return_request_id,
          refundRes.status === "Succeeded" ? "Refunded" : "RefundPending",
          params.reviewerUserId,
          params.faultParty,
          params.resolutionType || "REFUND",
        ],
      );

      // Append-Only Fault Attribution Ledger Entries (UC-F06 & NFR-P4-03)
      // Only record settled refund & clawback ledger entries when the gateway refund actually succeeded.
      if (refundRes.status === "Succeeded") {
        await client.query(
          `INSERT INTO financial_ledger_entries (
             order_id, return_request_id, refund_id, party_type, entry_type,
             direction, amount, settlement_status, fault_party, note
           ) VALUES ($1, $2, $3, 'CUSTOMER', 'REFUND_CUSTOMER', 'DEBIT', $4, 'SETTLED', $5, $6)`,
          [
            rr.order_id,
            rr.return_request_id,
            refundRes.refundId,
            amount,
            params.faultParty,
            `Hoàn tiền cho khách hàng (Nguồn lỗi: ${params.faultParty})`,
          ],
        );

        if (params.faultParty === "FACTORY") {
          await client.query(
            `INSERT INTO financial_ledger_entries (
               order_id, return_request_id, refund_id, party_type, party_id, entry_type,
               direction, amount, settlement_status, fault_party, note
             ) VALUES ($1, $2, $3, 'FACTORY', $4, 'FACTORY_CLAWBACK', 'DEBIT', $5, 'AVAILABLE', 'FACTORY', 'Ghi nhận công nợ cấn trừ xưởng in do lỗi sản xuất')`,
            [rr.order_id, rr.return_request_id, refundRes.refundId, rr.partner_id, amount],
          );
        } else if (params.faultParty === "CARRIER") {
          await client.query(
            `INSERT INTO financial_ledger_entries (
               order_id, return_request_id, refund_id, party_type, entry_type,
               direction, amount, settlement_status, fault_party, note
             ) VALUES ($1, $2, $3, 'CARRIER', 'CARRIER_CLAIM', 'DEBIT', $4, 'AVAILABLE', 'CARRIER', 'Yêu cầu 3PL bồi thường hư hỏng/mất hàng')`,
            [rr.order_id, rr.return_request_id, refundRes.refundId, amount],
          );
        }

        // Clawback unpaid designer royalty when order is refunded, matching the bucket (ON_HOLD vs AVAILABLE)
        const royaltyRows = await client.query<{
          party_id: string;
          net_royalty: string;
          on_hold_royalty: string;
        }>(
          `SELECT party_id,
                  SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE -amount END)::text AS net_royalty,
                  SUM(CASE WHEN entry_type = 'DESIGNER_ROYALTY' AND settlement_status = 'ON_HOLD'
                    THEN (CASE WHEN direction = 'CREDIT' THEN amount ELSE -amount END) ELSE 0 END)::text AS on_hold_royalty
           FROM financial_ledger_entries
           WHERE order_id = $1 AND entry_type IN ('DESIGNER_ROYALTY', 'DESIGNER_CLAWBACK') AND party_id IS NOT NULL
           GROUP BY party_id
           HAVING SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE -amount END) > 0`,
          [rr.order_id],
        );
        for (const dr of royaltyRows.rows) {
          const clawAmt = Math.min(Number(dr.net_royalty), amount);
          if (clawAmt > 0) {
            const clawStatus = Number(dr.on_hold_royalty) > 0 ? "ON_HOLD" : "AVAILABLE";
            await client.query(
              `INSERT INTO financial_ledger_entries (
                 order_id, return_request_id, refund_id, party_type, party_id, entry_type,
                 direction, amount, settlement_status, fault_party, note
               ) VALUES ($1, $2, $3, 'DESIGNER', $4, 'DESIGNER_CLAWBACK', 'DEBIT', $5, $6, $7, 'Thu hồi hoa hồng Designer tương ứng khoản hoàn tiền')`,
              [
                rr.order_id,
                rr.return_request_id,
                refundRes.refundId,
                dr.party_id,
                clawAmt,
                clawStatus,
                params.faultParty,
              ],
            );
          }
        }

        await client.query(
          `INSERT INTO notifications (
             order_id, recipient_id, channel, template_code, recipient_masked, payload_summary, status, sent_at
           ) VALUES ($1, $2, 'EMAIL', 'RETURN_APPROVED_REFUNDED', $3, $4::jsonb, 'Sent', NOW())`,
          [
            rr.order_id,
            rr.customer_id,
            maskEmail(rr.customer_email),
            JSON.stringify({
              orderCode: rr.order_code,
              refundAmount: amount,
              faultParty: params.faultParty,
            }),
          ],
        );
      }
    });

    if (refundRes.fullOrderRefunded) {
      await this.afterSalesPort.syncAfterSalesStatus(rr.order_id, "Refunded");
    }

    return {
      returnRequestId: rr.return_request_id,
      status: refundRes.status === "Succeeded" ? "Refunded" : "RefundPending",
      faultParty: params.faultParty,
      refund: refundRes,
    };
  }

  async listReturnRequests(statusFilter?: string, customerIdFilter?: string) {
    const params: unknown[] = [];
    const conditions: string[] = [];
    if (statusFilter) {
      params.push(statusFilter);
      conditions.push(`rr.status = $${params.length}`);
    }
    if (customerIdFilter) {
      params.push(customerIdFilter);
      conditions.push(`rr.customer_id = $${params.length}`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const { rows } = await query(
      `SELECT rr.*, o.order_code, o.total_amount, u.email AS customer_email,
              (SELECT oi.title_snapshot || ' (' || oi.color_snapshot || ' / ' || oi.size_snapshot || ')'
               FROM order_items oi WHERE oi.order_id = o.order_id LIMIT 1) AS item_summary,
              (SELECT m.image_key
               FROM order_items oi
               JOIN mockups m ON m.mockup_id = oi.mockup_id
               WHERE oi.order_id = o.order_id LIMIT 1) AS item_image_url,
              COALESCE(
                (SELECT json_agg(json_build_object(
                  'evidence_id', re.evidence_id,
                  'file_key', re.file_key,
                  'media_type', re.media_type,
                  'file_size_bytes', re.file_size_bytes
                )) FROM return_evidences re WHERE re.return_request_id = rr.return_request_id),
                '[]'::json
              ) AS evidences
       FROM return_requests rr
       JOIN orders o ON o.order_id = rr.order_id
       JOIN users u ON u.user_id = rr.customer_id
       ${where}
       ORDER BY rr.created_at DESC
       LIMIT 100`,
      params,
    );
    return rows;
  }

  async getReturnEvidenceSignedUrl(evidenceId: string) {
    const { rows } = await query<{ file_key: string; mime_type: string }>(
      `SELECT file_key, mime_type FROM return_evidences WHERE evidence_id = $1`,
      [evidenceId],
    );
    if (!rows[0]) throw new NotFoundError("EVIDENCE_NOT_FOUND", "Không tìm thấy bằng chứng khiếu nại.");
    const signed = await getSignedPrivateUrl(rows[0].file_key, 900);
    return { evidenceId, mimeType: rows[0].mime_type, ...signed };
  }

  /** UC-F09: Append-Only Escrow T+7 release -> transitions ON_HOLD to AVAILABLE via journal entries when hold_until <= asOf & no open ReturnRequests. */
  async releaseEscrowT7(asOfIso?: string) {
    const asOfParam = asOfIso ? new Date(asOfIso).toISOString() : new Date().toISOString();

    const eligible = await query<{
      order_id: string;
      party_id: string;
      net_on_hold: string;
    }>(
      `SELECT fle.order_id, fle.party_id,
              SUM(CASE WHEN fle.direction = 'CREDIT' THEN fle.amount ELSE -fle.amount END)::text AS net_on_hold
       FROM financial_ledger_entries fle
       JOIN orders o ON o.order_id = fle.order_id
       WHERE fle.party_type = 'DESIGNER'
         AND fle.entry_type = 'DESIGNER_ROYALTY'
         AND fle.settlement_status = 'ON_HOLD'
         AND fle.party_id IS NOT NULL
         AND o.status = 'Completed'
         AND NOT EXISTS (
           SELECT 1 FROM return_requests rr
           WHERE rr.order_id = fle.order_id
             AND rr.status IN ('Submitted', 'UnderReview', 'Approved', 'RefundPending')
         )
         AND NOT EXISTS (
           SELECT 1 FROM financial_ledger_entries cb
           WHERE cb.order_id = fle.order_id AND cb.entry_type = 'DESIGNER_CLAWBACK'
         )
       GROUP BY fle.order_id, fle.party_id
       HAVING MAX(fle.hold_until) <= $1::timestamptz
          AND SUM(CASE WHEN fle.direction = 'CREDIT' THEN fle.amount ELSE -fle.amount END) > 0`,
      [asOfParam],
    );

    let totalReleasedAmount = 0;
    const releasedItems: Array<{ orderId: string; designerProfileId: string; amount: number }> = [];

    if (eligible.rows.length > 0) {
      await withTransaction(async (client) => {
        for (const row of eligible.rows) {
          const amt = Number(row.net_on_hold);
          totalReleasedAmount += amt;
          releasedItems.push({ orderId: row.order_id, designerProfileId: row.party_id, amount: amt });

          await client.query(
            `INSERT INTO financial_ledger_entries (
               order_id, party_type, party_id, entry_type, direction, amount,
               settlement_status, note
             ) VALUES ($1, 'DESIGNER', $2, 'DESIGNER_ROYALTY', 'DEBIT', $3, 'ON_HOLD', 'Kết chuyển giải tỏa Escrow T+7 từ ON_HOLD')`,
            [row.order_id, row.party_id, amt],
          );

          await client.query(
            `INSERT INTO financial_ledger_entries (
               order_id, party_type, party_id, entry_type, direction, amount,
               settlement_status, note
             ) VALUES ($1, 'DESIGNER', $2, 'DESIGNER_ROYALTY', 'CREDIT', $3, 'AVAILABLE', 'Hoa hồng khả dụng để chi trả sau T+7 ngày')`,
            [row.order_id, row.party_id, amt],
          );
        }
      });
    }

    return {
      asOf: asOfParam,
      releasedCount: releasedItems.length,
      totalReleasedAmount,
      releasedItems,
    };
  }

  /** UC-F09: Monthly Designer Payout (Day 15, min threshold 200,000đ -> Paid vs RolledOver). */
  async runMonthlyDesignerPayouts(periodMonth?: string) {
    const month = periodMonth || new Date().toISOString().slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) {
      throw new BadRequestError("INVALID_PERIOD_MONTH", "Kỳ thanh toán phải có định dạng YYYY-MM.");
    }

    const balances = await query<{
      designer_profile_id: string;
      display_name: string;
      gross_royalty: string;
      clawback_amount: string;
      sample_order_id: string;
    }>(
      `SELECT fle.party_id AS designer_profile_id, dp.display_name,
              COALESCE(SUM(CASE WHEN fle.entry_type = 'DESIGNER_ROYALTY' AND fle.settlement_status = 'AVAILABLE'
                THEN (CASE WHEN fle.direction = 'CREDIT' THEN fle.amount ELSE -fle.amount END) ELSE 0 END), 0)::text AS gross_royalty,
              GREATEST(0,
                COALESCE(SUM(CASE WHEN fle.entry_type = 'DESIGNER_CLAWBACK' THEN fle.amount ELSE 0 END), 0) -
                COALESCE((SELECT SUM(dp2.clawback_amount) FROM designer_payouts dp2 WHERE dp2.designer_profile_id = fle.party_id AND dp2.status = 'Paid'), 0)
              )::text AS clawback_amount,
              MAX(fle.order_id::text)::text AS sample_order_id
       FROM financial_ledger_entries fle
       JOIN designer_profiles dp ON dp.designer_profile_id = fle.party_id
       WHERE fle.party_type = 'DESIGNER' AND fle.party_id IS NOT NULL
       GROUP BY fle.party_id, dp.display_name
       HAVING COALESCE(SUM(CASE WHEN fle.entry_type = 'DESIGNER_ROYALTY' AND fle.settlement_status = 'AVAILABLE'
         THEN (CASE WHEN fle.direction = 'CREDIT' THEN fle.amount ELSE -fle.amount END) ELSE 0 END), 0) > 0`,
    );

    const results: Array<Record<string, unknown>> = [];
    for (const row of balances.rows) {
      const gross = Number(row.gross_royalty);
      const clawback = Number(row.clawback_amount);
      const net = gross - clawback;
      const status = net >= MIN_PAYOUT_THRESHOLD ? "Paid" : "RolledOver";
      const bankRef = status === "Paid" ? `TC-PAY-${month.replace("-", "")}-${row.designer_profile_id.slice(0, 6)}` : null;

      const existing = await query<{ payout_id: string; status: string }>(
        `SELECT payout_id, status FROM designer_payouts WHERE designer_profile_id = $1 AND period_month = $2`,
        [row.designer_profile_id, month],
      );
      if (existing.rows[0]) {
        results.push({ ...existing.rows[0], designerProfileId: row.designer_profile_id, duplicate: true });
        continue;
      }

      const ins = await query(
        `INSERT INTO designer_payouts (
           designer_profile_id, period_month, gross_royalty, clawback_amount,
           net_amount, min_threshold, status, bank_ref, paid_at, note
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz, $10
         )
         RETURNING *`,
        [
          row.designer_profile_id,
          month,
          gross,
          clawback,
          net,
          MIN_PAYOUT_THRESHOLD,
          status,
          bankRef,
          status === "Paid" ? new Date().toISOString() : null,
          status === "Paid"
            ? `Chi trả hoa hồng kỳ ${month} cho ${row.display_name}`
            : `Cộng dồn sang kỳ sau do dưới ngưỡng ${MIN_PAYOUT_THRESHOLD.toLocaleString("vi-VN")}đ`,
        ],
      );

      if (status === "Paid" && row.sample_order_id && net > 0) {
        await query(
          `INSERT INTO financial_ledger_entries (
             order_id, party_type, party_id, entry_type, direction, amount, settlement_status, note
           ) VALUES ($1, 'DESIGNER', $2, 'DESIGNER_ROYALTY', 'DEBIT', $3, 'AVAILABLE', $4)`,
          [row.sample_order_id, row.designer_profile_id, gross, `Kết chuyển chi trả Payout kỳ ${month}`],
        );
        await query(
          `INSERT INTO financial_ledger_entries (
             order_id, party_type, party_id, entry_type, direction, amount, settlement_status, note
           ) VALUES ($1, 'DESIGNER', $2, 'DESIGNER_ROYALTY', 'CREDIT', $3, 'SETTLED', $4)`,
          [row.sample_order_id, row.designer_profile_id, net, `Đã chi trả Payout kỳ ${month} (${bankRef})`],
        );
      }
      results.push(ins.rows[0]);
    }

    return { periodMonth: month, minThreshold: MIN_PAYOUT_THRESHOLD, payouts: results };
  }

  /** UC-F09: Mark a Pending/Processing/Failed designer payout as Paid and persist bank reference. */
  async markDesignerPayoutPaid(payoutId: string, bankRef?: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payoutId)) {
      throw new BadRequestError("INVALID_PAYOUT_ID", "Mã bảng chi trả không hợp lệ.");
    }
    const existingRes = await query<{
      payout_id: string;
      status: string;
      bank_ref: string | null;
      paid_at: string | null;
    }>(`SELECT payout_id, status, bank_ref, paid_at FROM designer_payouts WHERE payout_id = $1`, [
      payoutId,
    ]);
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new NotFoundError("PAYOUT_NOT_FOUND", "Không tìm thấy bảng chi trả hoa hồng.");
    }
    if (existing.status === "Paid") {
      return existing;
    }
    if (existing.status === "RolledOver") {
      throw new BadRequestError(
        "PAYOUT_ROLLED_OVER",
        "Khoản này đã cộng dồn sang kỳ sau do chưa đạt ngưỡng tối thiểu.",
      );
    }

    const ref = bankRef?.trim() || `VCB-${Date.now().toString().slice(-6)}`;
    const updated = await query(
      `UPDATE designer_payouts
       SET status = 'Paid',
           bank_ref = $2,
           paid_at = NOW(),
           updated_at = NOW()
       WHERE payout_id = $1
       RETURNING *`,
      [payoutId, ref],
    );
    return updated.rows[0];
  }

  /** UC-F09: Advance partner settlement status Draft -> Reconciling -> Approved -> Settled. */
  async advancePartnerSettlement(settlementId: string, approvedByUserId: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(settlementId)) {
      throw new BadRequestError("INVALID_SETTLEMENT_ID", "Mã bảng kê đối soát không hợp lệ.");
    }
    const existingRes = await query<{ settlement_id: string; status: string }>(
      `SELECT settlement_id, status FROM partner_settlements WHERE settlement_id = $1`,
      [settlementId],
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new NotFoundError("SETTLEMENT_NOT_FOUND", "Không tìm thấy bảng kê đối soát đối tác.");
    }
    if (existing.status === "Settled") {
      return existing;
    }

    const nextStatus =
      existing.status === "Draft"
        ? "Reconciling"
        : existing.status === "Reconciling"
          ? "Approved"
          : "Settled";

    const updated = await query(
      `UPDATE partner_settlements
       SET status = $2::varchar,
           approved_by = CASE WHEN $2::varchar IN ('Approved', 'Settled') THEN COALESCE(approved_by, $3::uuid) ELSE approved_by END,
           settled_at = CASE WHEN $2::varchar = 'Settled' THEN NOW() ELSE settled_at END,
           updated_at = NOW()
       WHERE settlement_id = $1::uuid
       RETURNING *`,
      [settlementId, nextStatus, approvedByUserId],
    );
    return updated.rows[0];
  }

  /** UC-F09: Finance Dashboard Overview & Partner Settlement Aggregation. */
  async getFinanceOverview() {
    const ledgerSummary = await query(
      `SELECT entry_type, party_type, direction, settlement_status,
              COUNT(*)::int AS tx_count,
              SUM(amount)::numeric(14,2) AS total_amount
       FROM financial_ledger_entries
       GROUP BY entry_type, party_type, direction, settlement_status
       ORDER BY party_type, entry_type`,
    );

    const recentLedger = await query(
      `SELECT fle.*, o.order_code
       FROM financial_ledger_entries fle
       JOIN orders o ON o.order_id = fle.order_id
       ORDER BY fle.created_at DESC
       LIMIT 60`,
    );

    const payouts = await query(
      `SELECT dp.*, p.display_name, u.email
       FROM designer_payouts dp
       JOIN designer_profiles p ON p.designer_profile_id = dp.designer_profile_id
       JOIN users u ON u.user_id = p.user_id
       ORDER BY dp.created_at DESC
       LIMIT 50`,
    );

    const settlements = await query(
      `SELECT * FROM partner_settlements ORDER BY created_at DESC LIMIT 30`,
    );

    const q5FaultStats = await query(
      `SELECT COALESCE(fault_party, 'UNASSIGNED') AS fault_party, COUNT(*)::int AS request_count
       FROM return_requests GROUP BY fault_party`,
    );

    return {
      ledgerSummary: ledgerSummary.rows,
      recentLedger: recentLedger.rows,
      payouts: payouts.rows,
      settlements: settlements.rows,
      faultStats: q5FaultStats.rows,
    };
  }

  async createPartnerSettlement(params: {
    partnerType: "FACTORY" | "CARRIER";
    partnerCode: string;
    periodStart: string;
    periodEnd: string;
    approvedByUserId: string;
  }) {
    const partnerRes =
      params.partnerType === "FACTORY"
        ? await query<{ partner_id: string }>(
            `SELECT partner_id FROM partners WHERE code = $1`,
            [params.partnerCode],
          )
        : { rows: [] as Array<{ partner_id: string }> };

    const partnerId = partnerRes.rows[0]?.partner_id || null;
    if (params.partnerType === "FACTORY" && !partnerId) {
      throw new NotFoundError("PARTNER_NOT_FOUND", `Không tìm thấy xưởng in mã ${params.partnerCode}.`);
    }

    const totals = await query<{
      gross_payable: string;
      debit_clawback: string;
      carrier_claim: string;
    }>(
      `SELECT
         COALESCE(SUM(CASE WHEN entry_type = $1 THEN amount ELSE 0 END), 0)::text AS gross_payable,
         COALESCE(SUM(CASE WHEN entry_type = 'FACTORY_CLAWBACK' THEN amount ELSE 0 END), 0)::text AS debit_clawback,
         COALESCE(SUM(CASE WHEN entry_type = 'CARRIER_CLAIM' THEN amount ELSE 0 END), 0)::text AS carrier_claim
       FROM financial_ledger_entries
       WHERE created_at >= $2::date AND created_at < ($3::date + interval '1 day')
         AND party_type = $4
         AND ($5::uuid IS NULL OR party_id = $5)`,
      [
        params.partnerType === "FACTORY" ? "FACTORY_COST" : "CARRIER_FEE",
        params.periodStart,
        params.periodEnd,
        params.partnerType,
        params.partnerType === "FACTORY" ? partnerId : null,
      ],
    );

    const gross = Number(totals.rows[0]?.gross_payable || 0);
    const debit = params.partnerType === "FACTORY" ? Number(totals.rows[0]?.debit_clawback || 0) : 0;
    const claim = params.partnerType === "CARRIER" ? Number(totals.rows[0]?.carrier_claim || 0) : 0;
    const net = gross - debit - claim;

    const ins = await query(
      `INSERT INTO partner_settlements (
         partner_type, partner_id, partner_code, period_start, period_end,
         gross_payable, debit_note_clawback, carrier_claim_recovered,
         net_payable, status, approved_by, settled_at, note
       ) VALUES ($1, $2, $3, $4::date, $5::date, $6, $7, $8, $9, 'Approved', $10, NOW(), $11)
       ON CONFLICT (partner_type, partner_code, period_start, period_end)
       DO UPDATE SET gross_payable = EXCLUDED.gross_payable,
                     debit_note_clawback = EXCLUDED.debit_note_clawback,
                     carrier_claim_recovered = EXCLUDED.carrier_claim_recovered,
                     net_payable = EXCLUDED.net_payable,
                     updated_at = NOW()
       RETURNING *`,
      [
        params.partnerType,
        partnerId,
        params.partnerCode,
        params.periodStart,
        params.periodEnd,
        gross,
        debit,
        claim,
        net,
        params.approvedByUserId,
        `Kỳ đối soát ${params.partnerType} ${params.partnerCode}`,
      ],
    );

    return ins.rows[0];
  }

  async listShipments() {
    const { rows } = await query(
      `SELECT s.*, o.order_code, o.status AS order_status, o.total_amount, o.shipping_fee,
              o.shipping_address_snapshot,
              COALESCE(th.history, '[]'::json) AS history
       FROM shipments s
       JOIN orders o ON o.order_id = s.order_id
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object(
           'id', t.tracking_history_id,
           'fromStatus', t.from_status,
           'toStatus', t.to_status,
           'source', t.source,
           'location', t.location,
           'description', t.description,
           'occurredAt', t.occurred_at
         ) ORDER BY t.occurred_at DESC) AS history
         FROM tracking_history t
         WHERE t.shipment_id = s.shipment_id
       ) th ON TRUE
       ORDER BY s.created_at DESC
       LIMIT 100`,
    );
    return rows;
  }

  async advanceShipmentByOps(
    shipmentId: string,
    nextStatus: "PickedUp" | "InTransit" | "Delivered" | "DeliveryFailed",
    location?: string,
    description?: string,
  ) {
    if (!["PickedUp", "InTransit", "Delivered", "DeliveryFailed"].includes(nextStatus)) {
      throw new BadRequestError("INVALID_3PL_STATUS", `Trạng thái 3PL ${nextStatus} không hợp lệ.`);
    }
    const shRes = await query<{ shipment_id: string; order_id: string; tracking_number: string }>(
      `SELECT shipment_id, order_id, tracking_number FROM shipments WHERE shipment_id = $1`,
      [shipmentId],
    );
    const sh = shRes.rows[0];
    if (!sh) throw new NotFoundError("SHIPMENT_NOT_FOUND", "Không tìm thấy vận đơn.");

    const eventId = `ops-3pl-${crypto.randomUUID()}`;
    const ts = String(Math.floor(Date.now() / 1000));
    const payload = {
      tracking_number: sh.tracking_number,
      order_id: sh.order_id,
      status: nextStatus,
      location:
        location?.trim() ||
        (nextStatus === "Delivered" ? "Địa chỉ khách hàng" : "Trung tâm khai thác 3PL"),
      description:
        description?.trim() ||
        (nextStatus === "PickedUp"
          ? "Shipper đã lấy hàng tại kho xưởng in đối tác."
          : nextStatus === "InTransit"
            ? "Đơn hàng đang trên tuyến trung chuyển giao tới khách."
            : nextStatus === "Delivered"
              ? "Giao hàng thành công tới người nhận."
              : "Giao hàng thất bại (Khách vắng mặt / Không liên hệ được)."),
    };
    const rawBody = JSON.stringify(payload);
    const signature = hmacSha256Hex(env.threeplWebhookSecret, `${ts}.${rawBody}`);
    return this.handle3plCallback({
      headers: { eventId, timestamp: ts, signature },
      rawBody,
      payload,
    });
  }

  async reshipFailedShipmentByOps(
    shipmentId: string,
    faultParty: "CUSTOMER" | "CARRIER" | "FACTORY" | "DESIGNER_TEECRAFT",
  ) {
    const shRes = await query<{
      shipment_id: string;
      order_id: string;
      carrier_code: string;
      status: string;
      insured_value: string;
      shipping_fee: string;
      failed_attempts: number;
    }>(
      `SELECT s.shipment_id, s.order_id, s.carrier_code, s.status, s.insured_value, o.shipping_fee, s.failed_attempts
       FROM shipments s
       JOIN orders o ON o.order_id = s.order_id
       WHERE s.shipment_id = $1`,
      [shipmentId],
    );
    const sh = shRes.rows[0];
    if (!sh) throw new NotFoundError("SHIPMENT_NOT_FOUND", "Không tìm thấy vận đơn.");

    await withTransaction(async (client) => {
      await client.query(
        `UPDATE shipments
         SET status = 'InTransit',
             failed_attempts = 0,
             reship_fee = CASE WHEN $2 = 'CUSTOMER' THEN 35000 ELSE reship_fee END,
             updated_at = NOW()
         WHERE shipment_id = $1`,
        [shipmentId, faultParty],
      );

      await client.query(
        `INSERT INTO tracking_history (
           shipment_id, from_status, to_status, source, location, description, raw_payload
         ) VALUES ($1, $2, 'InTransit', 'OPS', 'Kho điều phối hoàn trả TeeCraft', $3, $4::jsonb)`,
        [
          shipmentId,
          sh.status,
          faultParty === "CUSTOMER"
            ? "Khách thanh toán phí gửi lại (35.000đ) — Xuất kho gửi lại lần mới."
            : "Đơn vị vận chuyển nhận lỗi (G4) — Gửi lại miễn phí cho khách.",
          JSON.stringify({ faultParty, action: "RESHIP" }),
        ],
      );

      if (faultParty === "CUSTOMER") {
        await client.query(
          `INSERT INTO financial_ledger_entries (
             order_id, party_type, party_id, entry_type, direction, amount, settlement_status, note
           ) VALUES ($1, 'CUSTOMER', NULL, 'RESHIP_FEE', 'DEBIT', 35000, 'AVAILABLE', 'Thu phí gửi lại do giao thất bại 3 lần phía khách hàng')`,
          [sh.order_id],
        );
      } else if (faultParty === "CARRIER") {
        const claimAmt = Math.max(Number(sh.insured_value || 0), Number(sh.shipping_fee || 30000));
        if (claimAmt > 0) {
          await client.query(
            `INSERT INTO financial_ledger_entries (
               order_id, party_type, party_id, entry_type, direction, amount, settlement_status, note
             ) VALUES ($1, 'CARRIER', NULL, 'CARRIER_CLAIM', 'DEBIT', $2, 'AVAILABLE', $3)`,
            [sh.order_id, claimAmt, `Yêu cầu bồi thường 3PL (${sh.carrier_code}) do lỗi giao vận`],
          );
        }
      }
    });

    await this.afterSalesPort.syncAfterSalesStatus(sh.order_id, "Shipping");
    return { reshipped: true, shipmentId, status: "InTransit", faultParty };
  }
}
