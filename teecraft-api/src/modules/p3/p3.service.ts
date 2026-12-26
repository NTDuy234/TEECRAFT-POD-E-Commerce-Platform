import { Queue, Worker, type Job } from "bullmq";
import crypto from "node:crypto";
import { env } from "../../config/env.js";
import { hmacSha256Hex, maskEmail, safeCompareHex } from "../../infra/crypto.js";
import { query, withTransaction } from "../../infra/db.js";
import { getSignedPrivateUrl } from "../../infra/minio.js";
import { createRedisConnection } from "../../infra/redis.js";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from "../../shared/errors.js";
import { eventBus } from "../../shared/event-bus.js";
import type {
  ApprovalRequestPayload,
  IModerationGateway,
  IOrderProductionStatusPort,
  IOrderReprintPort,
  IOrderRevokePort,
  IPaymentRefundPort,
} from "../../shared/ports.js";
import { PartnerAdapterRegistry } from "./partner-adapter.js";

const PRODUCTION_QUEUE_NAME =
  process.env.BULL_QUEUE_NAME || "teecraft-production-dispatch";

const STATUS_RANK: Record<string, number> = {
  Pending: 0,
  Sending: 1,
  Retrying: 2,
  FailedFinal: 2,
  Acknowledged: 3,
  InProduction: 4,
  Packed: 5,
};

type DispatchJobData = {
  productionOrderId: string;
  triggerSource?: "AUTO" | "RETRY" | "OPS_MANUAL_RETRY" | "OPS_FAILOVER";
};

export class P3FulfillmentService
  implements IModerationGateway, IOrderRevokePort, IOrderReprintPort
{
  private readonly adapterRegistry = new PartnerAdapterRegistry();
  private readonly queueConnection = createRedisConnection();
  private readonly dispatchQueue: Queue<DispatchJobData>;
  private workerConnection: ReturnType<typeof createRedisConnection> | null = null;
  private dispatchWorker: Worker<DispatchJobData> | null = null;
  private retryDelayOverrideMs: number | null = null;

  constructor(
    private readonly orderProductionPort: IOrderProductionStatusPort,
    private readonly paymentRefundPort: IPaymentRefundPort,
  ) {
    this.dispatchQueue = new Queue<DispatchJobData>(PRODUCTION_QUEUE_NAME, {
      connection: this.queueConnection,
      defaultJobOptions: {
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    });

    // Listen to P2 Order.Approved -> automatically create ProductionOrder & push to print factory (UC-F02)
    eventBus.on("order.approved", async ({ orderId }) => {
      try {
        await this.createAndEnqueueProductionOrder(orderId);
      } catch (err) {
        console.error(`[P3] Failed auto-dispatch for order ${orderId}:`, err);
      }
    });
  }

  /** Used in automated tests to avoid 5-minute waits when verifying 3x BullMQ retry -> FailedFinal. */
  setRetryDelayOverrideForTest(delayMs: number | null) {
    this.retryDelayOverrideMs = delayMs;
  }

  startWorker() {
    if (this.dispatchWorker) return;
    this.workerConnection = createRedisConnection();
    this.dispatchWorker = new Worker<DispatchJobData>(
      PRODUCTION_QUEUE_NAME,
      async (job: Job<DispatchJobData>) => {
        await this.processDispatchJob(job.data.productionOrderId);
      },
      {
        connection: this.workerConnection,
        concurrency: env.bullmqLowPoll ? 2 : 5,
        ...(env.bullmqLowPoll
          ? { drainDelay: 30, stalledInterval: 300000 }
          : {}),
      },
    );
    this.dispatchWorker.on("failed", (job, err) => {
      console.error(`[P3 Worker] Job ${job?.id} error:`, err.message);
    });
  }

  async stopWorker() {
    if (this.dispatchWorker) {
      await this.dispatchWorker.close();
      this.dispatchWorker = null;
    }
    this.workerConnection?.disconnect();
    this.workerConnection = null;
    await this.dispatchQueue.close();
    this.queueConnection.disconnect();
  }

  private getEffectiveRetryDelayMs(): number {
    return this.retryDelayOverrideMs ?? env.webhookRetryDelayMs;
  }

  /** Called by P1 when a designer submits a design version for moderation (FR-F-01 / UC-F01). */
  async submitDesignForApproval(payload: ApprovalRequestPayload): Promise<{ approvalId: string }> {
    return withTransaction(async (client) => {
      const existing = await client.query<{ approval_id: string }>(
        `SELECT approval_id FROM approvals
         WHERE design_version_id = $1 AND status = 'Pending' LIMIT 1`,
        [payload.designVersionId],
      );
      if (existing.rows[0]) {
        return { approvalId: existing.rows[0].approval_id };
      }

      const { rows } = await client.query<{ approval_id: string }>(
        `INSERT INTO approvals (target_type, design_version_id, status, checklist_json)
         VALUES ('DESIGN_VERSION', $1, 'Pending', $2)
         RETURNING approval_id`,
        [payload.designVersionId, JSON.stringify({ submittedDpi: payload.dpi, license: payload.license })],
      );
      const approvalId = rows[0].approval_id;

      await client.query(
        `INSERT INTO approval_logs (
           approval_id, actor_id, actor_role, action, from_status, to_status, note
         ) VALUES ($1, $2, 'DESIGNER', 'SUBMITTED', 'Draft', 'Submitted', $3)`,
        [approvalId, payload.submitterUserId, `Nộp duyệt phiên bản v${payload.versionNo}: ${payload.title}`],
      );

      return { approvalId };
    });
  }

  /** UC-F01: List moderation queue for Reviewer/Admin. */
  async listApprovalQueue(statusFilter?: string) {
    const params: unknown[] = [];
    let where = `WHERE a.target_type = 'DESIGN_VERSION'`;
    if (statusFilter) {
      params.push(statusFilter);
      where += ` AND a.status = $1`;
    }

    const { rows } = await query(
      `SELECT a.approval_id, a.status, a.checklist_json, a.reason_code, a.reason_detail,
              a.reviewed_at, a.created_at,
              dv.version_id AS design_version_id, dv.version_no, dv.file_key, dv.file_hash,
              dv.dpi, dv.width_px, dv.height_px,
              d.design_id, d.title, d.description, d.license AS license_declaration,
              d.status AS design_status, d.base_price,
              (SELECT m.image_key FROM mockups m WHERE m.version_id = dv.version_id ORDER BY m.is_primary DESC, m.created_at DESC LIMIT 1) AS mockup_image_key,
              COALESCE(
                (SELECT array_agg(t.name ORDER BY t.name)
                 FROM design_tags dt JOIN tags t ON t.tag_id = dt.tag_id
                 WHERE dt.design_id = d.design_id),
                ARRAY[]::text[]
              ) AS tags,
              dp.display_name AS designer_name, u.email AS designer_email,
              COALESCE(rev.full_name, '') AS reviewer_name
       FROM approvals a
       JOIN design_versions dv ON dv.version_id = a.design_version_id
       JOIN designs d ON d.design_id = dv.design_id
       JOIN designer_profiles dp ON dp.designer_profile_id = d.designer_id
       JOIN users u ON u.user_id = dp.user_id
       LEFT JOIN users rev ON rev.user_id = a.reviewer_id
       ${where}
       ORDER BY CASE WHEN a.status = 'Pending' THEN 0 ELSE 1 END, a.created_at DESC
       LIMIT 100`,
      params,
    );
    return rows;
  }

  /** UC-F01: Generate 15-minute Signed URL so Reviewer can inspect private artwork securely. */
  async getReviewSignedUrl(approvalId: string) {
    const { rows } = await query<{ file_key: string; version_no: number; title: string }>(
      `SELECT dv.file_key, dv.version_no, d.title
       FROM approvals a
       JOIN design_versions dv ON dv.version_id = a.design_version_id
       JOIN designs d ON d.design_id = dv.design_id
       WHERE a.approval_id = $1`,
      [approvalId],
    );
    if (!rows[0]) throw new NotFoundError("APPROVAL_NOT_FOUND", "Không tìm thấy hồ sơ duyệt thiết kế.");
    const signed = await getSignedPrivateUrl(rows[0].file_key, 900); // 15 minutes strictly (UC-F01)
    return {
      approvalId,
      title: rows[0].title,
      versionNo: rows[0].version_no,
      fileKey: rows[0].file_key,
      ...signed,
    };
  }

  async listApprovalLogs() {
    const { rows } = await query(
      `SELECT al.approval_log_id, al.approval_id, al.actor_role, al.action,
              al.from_status, al.to_status, al.evidence_url,
              REPLACE(al.note, 'Sài Gòn Sau Nửa Đêm', 'Alchemist Brothers') AS note,
              al.created_at,
              d.title AS design_title, d.design_id, dv.version_no,
              COALESCE(u.full_name, al.actor_role) AS actor_name
       FROM approval_logs al
       JOIN approvals a ON a.approval_id = al.approval_id
       LEFT JOIN design_versions dv ON dv.version_id = a.design_version_id
       LEFT JOIN designs d ON d.design_id = dv.design_id
       LEFT JOIN users u ON u.user_id = al.actor_id
       ORDER BY al.created_at DESC
       LIMIT 120`,
    );
    return rows;
  }

  /** UC-F01: Approve design after validating 5-criteria checklist. */
  // [Sequence S3 - Bước 2] Dịch vụ P3 xử lý duyệt thiết kế (approveDesign)
  async approveDesign(params: {
    approvalId: string;
    reviewerUserId: string;
    checklist: Record<string, boolean>;
    note?: string;
  }) {
    const entries = Object.values(params.checklist || {});
    if (entries.length < 5 || entries.some((v) => v !== true)) {
      throw new BadRequestError(
        "CHECKLIST_INCOMPLETE",
        "Vui lòng xác nhận đủ 5/5 tiêu chí kiểm duyệt trước khi phê duyệt.",
      );
    }

    const tx = await withTransaction(async (client) => {
      const { rows } = await client.query<{
        approval_id: string;
        status: string;
        design_version_id: string;
        design_id: string;
        designer_user_id: string;
        designer_email: string;
        title: string;
      }>(
        `SELECT a.approval_id, a.status, dv.version_id AS design_version_id, d.design_id,
                dp.user_id AS designer_user_id, u.email AS designer_email, d.title
         FROM approvals a
         JOIN design_versions dv ON dv.version_id = a.design_version_id
         JOIN designs d ON d.design_id = dv.design_id
         JOIN designer_profiles dp ON dp.designer_profile_id = d.designer_id
         JOIN users u ON u.user_id = dp.user_id
         WHERE a.approval_id = $1
         FOR UPDATE OF a`,
        [params.approvalId],
      );
      const row = rows[0];
      if (!row) throw new NotFoundError("APPROVAL_NOT_FOUND", "Không tìm thấy hồ sơ duyệt.");
      if (row.status !== "Pending") {
        throw new ConflictError("APPROVAL_ALREADY_PROCESSED", `Hồ sơ duyệt đang ở trạng thái ${row.status}.`);
      }

      // [Sequence S3 - Bước 3 & 4] Lưu kết quả duyệt (approvals) & nhật ký kiểm duyệt (approval_logs) vào PostgreSQL
      await client.query(
        `UPDATE approvals
         SET status = 'Approved', reviewer_id = $2, checklist_json = $3, reviewed_at = NOW()
         WHERE approval_id = $1`,
        [params.approvalId, params.reviewerUserId, JSON.stringify(params.checklist)],
      );

      await client.query(
        `INSERT INTO approval_logs (
           approval_id, actor_id, actor_role, action, from_status, to_status, note
         ) VALUES ($1, $2, 'REVIEWER', 'APPROVED', 'Submitted', 'Published', $3)`,
        [params.approvalId, params.reviewerUserId, params.note || "Đạt đủ 5 tiêu chí kiểm duyệt."],
      );

      await client.query(
        `INSERT INTO notifications (
           recipient_id, channel, template_code, recipient_masked, payload_summary, status, sent_at
         ) VALUES ($1, 'IN_APP', 'DESIGN_APPROVED', $2, $3, 'Sent', NOW())`,
        [
          row.designer_user_id,
          maskEmail(row.designer_email),
          JSON.stringify({
            designId: row.design_id,
            message: `Thiết kế "${row.title}" đã được duyệt và xuất bản lên cửa hàng.`,
          }),
        ],
      );

      return row;
    });

    await eventBus.emitAsync("approval.approved", {
      designId: tx.design_id,
      designVersionId: tx.design_version_id,
    });

    return {
      approvalId: tx.approval_id,
      designId: tx.design_id,
      designVersionId: tx.design_version_id,
      status: "Approved",
    };
  }

  /** UC-F01: Reject design with mandatory reasonCode & reasonDetail. */
  async rejectDesign(params: {
    approvalId: string;
    reviewerUserId: string;
    reasonCode: string;
    reasonDetail: string;
    checklist?: Record<string, boolean>;
  }) {
    if (!params.reasonCode?.trim() || !params.reasonDetail?.trim()) {
      throw new BadRequestError("REASON_REQUIRED", "Bắt buộc nhập mã lý do và mô tả chi tiết khi từ chối.");
    }

    const tx = await withTransaction(async (client) => {
      const { rows } = await client.query<{
        approval_id: string;
        status: string;
        design_version_id: string;
        design_id: string;
        designer_user_id: string;
        designer_email: string;
        title: string;
      }>(
        `SELECT a.approval_id, a.status, dv.version_id AS design_version_id, d.design_id,
                dp.user_id AS designer_user_id, u.email AS designer_email, d.title
         FROM approvals a
         JOIN design_versions dv ON dv.version_id = a.design_version_id
         JOIN designs d ON d.design_id = dv.design_id
         JOIN designer_profiles dp ON dp.designer_profile_id = d.designer_id
         JOIN users u ON u.user_id = dp.user_id
         WHERE a.approval_id = $1
         FOR UPDATE OF a`,
        [params.approvalId],
      );
      const row = rows[0];
      if (!row) throw new NotFoundError("APPROVAL_NOT_FOUND", "Không tìm thấy hồ sơ duyệt.");
      if (row.status !== "Pending") {
        throw new ConflictError("APPROVAL_ALREADY_PROCESSED", `Hồ sơ duyệt đang ở trạng thái ${row.status}.`);
      }

      await client.query(
        `UPDATE approvals
         SET status = 'Rejected', reviewer_id = $2, checklist_json = $3,
             reason_code = $4, reason_detail = $5, reviewed_at = NOW()
         WHERE approval_id = $1`,
        [
          params.approvalId,
          params.reviewerUserId,
          JSON.stringify(params.checklist || {}),
          params.reasonCode.trim(),
          params.reasonDetail.trim(),
        ],
      );

      await client.query(
        `INSERT INTO approval_logs (
           approval_id, actor_id, actor_role, action, from_status, to_status, note
         ) VALUES ($1, $2, 'REVIEWER', 'REJECTED', 'Submitted', 'Rejected', $3)`,
        [params.approvalId, params.reviewerUserId, `${params.reasonCode}: ${params.reasonDetail}`],
      );

      await client.query(
        `INSERT INTO notifications (
           recipient_id, channel, template_code, recipient_masked, payload_summary, status, sent_at
         ) VALUES ($1, 'IN_APP', 'DESIGN_REJECTED', $2, $3, 'Sent', NOW())`,
        [
          row.designer_user_id,
          maskEmail(row.designer_email),
          JSON.stringify({
            designId: row.design_id,
            reasonCode: params.reasonCode,
            message: `Thiết kế "${row.title}" bị từ chối (${params.reasonCode}): ${params.reasonDetail}`,
          }),
        ],
      );

      return row;
    });

    eventBus.emit("approval.rejected", {
      designId: tx.design_id,
      designVersionId: tx.design_version_id,
      reasonCode: params.reasonCode,
      reasonDetail: params.reasonDetail,
    });

    await new Promise((r) => setTimeout(r, 50));

    return {
      approvalId: tx.approval_id,
      designId: tx.design_id,
      status: "Rejected",
      reasonCode: params.reasonCode,
    };
  }

  /** UC-F01 + DL-07: Copyright Takedown -> hides product AND revokes/refunds active orders. */
  async takedownDesign(params: {
    designId: string;
    reviewerUserId: string;
    reasonCode: string;
    reasonDetail: string;
    evidenceUrl?: string;
  }) {
    if (!params.reasonDetail?.trim()) {
      throw new BadRequestError("TAKEDOWN_REASON_REQUIRED", "Vui lòng nhập lý do gỡ bỏ vi phạm SHTT.");
    }
    const reasonCode = params.reasonCode?.trim() || "COPYRIGHT_INFRINGEMENT";

    const designInfo = await query<{
      design_id: string;
      status: string;
      active_version_id: string;
      designer_user_id: string;
      designer_email: string;
      title: string;
      latest_approval_id: string | null;
    }>(
      `SELECT d.design_id, d.status, dv.version_id AS active_version_id,
              dp.user_id AS designer_user_id, u.email AS designer_email, d.title,
              (SELECT a.approval_id FROM approvals a WHERE a.design_version_id = dv.version_id ORDER BY a.created_at DESC LIMIT 1) AS latest_approval_id
       FROM designs d
       JOIN design_versions dv ON dv.design_id = d.design_id
       JOIN designer_profiles dp ON dp.designer_profile_id = d.designer_id
       JOIN users u ON u.user_id = dp.user_id
       WHERE d.design_id = $1
       ORDER BY dv.version_no DESC
       LIMIT 1`,
      [params.designId],
    );
    const design = designInfo.rows[0];
    if (!design) throw new NotFoundError("DESIGN_NOT_FOUND", "Không tìm thấy thiết kế.");

    let approvalId = design.latest_approval_id;
    if (!approvalId) {
      const created = await query<{ approval_id: string }>(
        `INSERT INTO approvals (target_type, design_version_id, reviewer_id, status, reason_code, reason_detail, reviewed_at)
         VALUES ('DESIGN_VERSION', $1, $2, 'Rejected', $3, $4, NOW())
         RETURNING approval_id`,
        [design.active_version_id, params.reviewerUserId, reasonCode, params.reasonDetail],
      );
      approvalId = created.rows[0].approval_id;
    }

    await query(
      `INSERT INTO approval_logs (
         approval_id, actor_id, actor_role, action, from_status, to_status, evidence_url, note
       ) VALUES ($1, $2, 'REVIEWER', 'TAKEDOWN', $3, 'TakenDown', $4, $5)`,
      [
        approvalId,
        params.reviewerUserId,
        design.status,
        params.evidenceUrl || null,
        `${reasonCode}: ${params.reasonDetail}`,
      ],
    );

    await query(
      `INSERT INTO notifications (
         recipient_id, channel, template_code, recipient_masked, payload_summary, status, sent_at
       ) VALUES ($1, 'IN_APP', 'DESIGN_TAKEDOWN', $2, $3, 'Sent', NOW())`,
      [
        design.designer_user_id,
        maskEmail(design.designer_email),
        JSON.stringify({
          designId: design.design_id,
          reasonCode,
          message: `Thiết kế "${design.title}" đã bị gỡ (SHTT): ${params.reasonDetail}`,
        }),
      ],
    );

    eventBus.emit("design.takedown", {
      designId: design.design_id,
      designVersionId: design.active_version_id,
      reasonCode,
      evidenceUrl: params.evidenceUrl,
    });

    // DL-07: Scan active orders using this design & revoke + refund
    const activeOrders = await query<{
      order_id: string;
      order_code: string;
      status: string;
      total_amount: string;
      payment_id: string | null;
      user_id: string;
      customer_email: string;
    }>(
      `SELECT DISTINCT o.order_id, o.order_code, o.status, o.total_amount, o.user_id,
              u.email AS customer_email,
              (SELECT p.payment_id FROM payments p WHERE p.order_id = o.order_id AND p.status = 'Success' ORDER BY p.created_at DESC LIMIT 1) AS payment_id
       FROM orders o
       JOIN users u ON u.user_id = o.user_id
       JOIN order_items oi ON oi.order_id = o.order_id
       JOIN product_variants pv ON pv.variant_id = oi.variant_id
       JOIN products cp ON cp.product_id = pv.product_id
       WHERE cp.design_id = $1
         AND o.status IN ('Created', 'Approved', 'InProduction', 'Packed', 'Shipping')`,
      [params.designId],
    );

    const affectedOrders: Array<{ orderId: string; orderCode: string; action: string }> = [];

    for (const ord of activeOrders.rows) {
      const rev = await this.revokeOrder(ord.order_id, "COPYRIGHT_TAKEDOWN", params.reviewerUserId);
      if (rev.revoked) {
        await this.orderProductionPort.markOrderCanceledByRevoke(ord.order_id);
        if (ord.payment_id) {
          const refundRes = await this.paymentRefundPort.executeRefund({
            returnRequestId: null,
            refundSource: "COPYRIGHT_TAKEDOWN",
            orderId: ord.order_id,
            paymentId: ord.payment_id,
            idempotencyKey: `takedown-refund-${ord.order_id}`,
            refundType: "FULL",
            amount: Number(ord.total_amount),
            faultParty: "DESIGNER_TEECRAFT",
            processedByUserId: params.reviewerUserId,
          });
          if (refundRes.status === "Succeeded") {
            await query(
              `INSERT INTO financial_ledger_entries (
                 order_id, refund_id, party_type, entry_type,
                 direction, amount, settlement_status, fault_party, note
               ) VALUES ($1, $2, 'CUSTOMER', 'REFUND_CUSTOMER', 'DEBIT', $3, 'SETTLED', 'DESIGNER_TEECRAFT', 'Hoàn tiền khách hàng do gỡ thiết kế vi phạm SHTT (DL-07)')`,
              [ord.order_id, refundRes.refundId, Number(ord.total_amount)],
            );
          }
        } else {
          await query(
            `UPDATE payments SET status = 'Failed', updated_at = NOW() WHERE order_id = $1 AND status = 'Pending'`,
            [ord.order_id],
          );
        }
        await query(
          `INSERT INTO notifications (order_id, recipient_id, channel, template_code, recipient_masked, payload_summary, status, sent_at)
           VALUES ($1, $2, 'EMAIL', 'DL07_TAKEDOWN_REFUND', $3, $4, 'Sent', NOW())`,
          [
            ord.order_id,
            ord.user_id,
            maskEmail(ord.customer_email),
            JSON.stringify({
              orderCode: ord.order_code,
              message: `Đơn ${ord.order_code} đã được hủy và hoàn tiền 100% do mẫu thiết kế bị gỡ SHTT.`,
            }),
          ],
        );
        affectedOrders.push({ orderId: ord.order_id, orderCode: ord.order_code, action: "REVOKED_AND_REFUNDED" });
      } else {
        await query(
          `INSERT INTO notifications (order_id, recipient_id, channel, template_code, recipient_masked, payload_summary, status, sent_at)
           VALUES ($1, $2, 'IN_APP', 'DL07_OPS_MANUAL_COMPENSATION', $3, $4, 'Sent', NOW())`,
          [
            ord.order_id,
            ord.user_id,
            maskEmail(ord.customer_email),
            JSON.stringify({
              orderCode: ord.order_code,
              status: rev.status,
              message: `Cảnh báo DL-07: Đơn ${ord.order_code} đang ở trạng thái ${rev.status} khi thiết kế bị gỡ SHTT. Cần hoàn tiền không cần hoàn hàng.`,
            }),
          ],
        );
        affectedOrders.push({ orderId: ord.order_id, orderCode: ord.order_code, action: `FLAGGED_DL07_${rev.status}` });
      }
    }

    await new Promise((r) => setTimeout(r, 60));

    return {
      designId: design.design_id,
      status: "TakenDown",
      reasonCode,
      affectedOrders,
    };
  }

  /** UC-F02: Create ProductionOrder for an Approved order and push into BullMQ queue. */
  // [Sequence S3 - Bước 6] Tạo lệnh in trạng thái Pending trong PostgreSQL & đẩy vào hàng đợi gửi xưởng
  async createAndEnqueueProductionOrder(orderId: string) {
    const existing = await query<{ production_order_id: string; status: string }>(
      `SELECT production_order_id, status
       FROM production_orders
       WHERE order_id = $1 AND return_request_id IS NULL`,
      [orderId],
    );
    if (existing.rows[0]) {
      return {
        productionOrderId: existing.rows[0].production_order_id,
        status: existing.rows[0].status,
        duplicate: true,
      };
    }

    const orderItems = await query<{
      order_item_id: string;
      quantity: number;
      sku: string;
      size: string;
      color: string;
      file_key: string;
      print_area: string;
      order_status: string;
    }>(
      `SELECT oi.order_item_id, oi.quantity, COALESCE(pv.sku, oi.sku_snapshot) AS sku,
              COALESCE(pv.size, oi.size_snapshot) AS size,
              COALESCE(pv.color, oi.color_snapshot) AS color,
              COALESCE(dv.file_key, oi.custom_file_key) AS file_key,
              CASE
                WHEN UPPER(COALESCE(oi.print_side, '')) IN ('MẶT SAU', 'BACK') THEN 'BACK'
                ELSE COALESCE(m.placement, 'FRONT')
              END AS print_area,
              o.status AS order_status
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.order_id
       LEFT JOIN product_variants pv ON pv.variant_id = oi.variant_id
       LEFT JOIN products cp ON cp.product_id = pv.product_id
       LEFT JOIN design_versions dv ON dv.version_id = oi.design_version_id
       LEFT JOIN mockups m ON m.mockup_id = COALESCE(oi.mockup_id, cp.mockup_id)
       WHERE o.order_id = $1`,
      [orderId],
    );
    if (orderItems.rows.length === 0) {
      throw new NotFoundError("ORDER_ITEMS_NOT_FOUND", `Đơn hàng ${orderId} không có sản phẩm.`);
    }

    // Pre-flight validation (UC-F02 step 2)
    for (const item of orderItems.rows) {
      if (!item.sku || !item.file_key || item.quantity <= 0) {
        throw new BadRequestError(
          "PREFLIGHT_VALIDATION_FAILED",
          `Thiếu SKU hoặc file in cho item ${item.order_item_id}.`,
        );
      }
    }

    const partnerRes = await query<{ partner_id: string; code: string }>(
      `SELECT partner_id, code FROM partners WHERE status = 'ACTIVE' ORDER BY priority ASC LIMIT 1`,
    );
    if (!partnerRes.rows[0]) {
      throw new NotFoundError("NO_ACTIVE_PARTNER", "Không có xưởng in nào đang hoạt động.");
    }

    const txOut = await withTransaction(async (client) => {
      // Serialize concurrent auto-dispatch (order.approved event) vs Ops manual dispatch for the same order
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [orderId]);
      const lockedExisting = await client.query<{ production_order_id: string; status: string }>(
        `SELECT production_order_id, status
         FROM production_orders
         WHERE order_id = $1 AND return_request_id IS NULL`,
        [orderId],
      );
      if (lockedExisting.rows[0]) {
        return {
          productionOrderId: lockedExisting.rows[0].production_order_id,
          status: lockedExisting.rows[0].status,
          duplicate: true,
        };
      }

      const poRes = await client.query<{ production_order_id: string }>(
        `INSERT INTO production_orders (order_id, partner_id, status, retry_count)
         VALUES ($1, $2, 'Pending', 0)
         RETURNING production_order_id`,
        [orderId, partnerRes.rows[0].partner_id],
      );
      const poId = poRes.rows[0].production_order_id;

      for (const item of orderItems.rows) {
        await client.query(
          `INSERT INTO production_items (
             production_order_id, order_item_id, partner_sku, print_area, print_file_key, size, color, quantity
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [poId, item.order_item_id, item.sku, item.print_area, item.file_key, item.size, item.color, item.quantity],
        );
      }

      await client.query(
        `INSERT INTO production_status_history (
           production_order_id, from_status, to_status, source, note
         ) VALUES ($1, NULL, 'Pending', 'SYSTEM', 'Khởi tạo lệnh sản xuất sau khi đơn hàng được duyệt.')`,
        [poId],
      );

      return { productionOrderId: poId, status: "Pending", duplicate: false };
    });

    if (txOut.duplicate) {
      return txOut;
    }

    await this.dispatchQueue.add("dispatch", {
      productionOrderId: txOut.productionOrderId,
      triggerSource: "AUTO",
    });
    return txOut;
  }

  /** UC-C08 / P4 REPRINT: Create a dedicated reprint production order when a return request chooses REPRINT. */
  async createAndEnqueueReprintOrder(input: {
    orderId: string;
    returnRequestId: string;
    faultParty: "FACTORY" | "CARRIER" | "DESIGNER_TEECRAFT" | "CUSTOMER";
  }): Promise<{ productionOrderId: string; partnerCode: string; status: string }> {
    const existing = await query<{ production_order_id: string; status: string; partner_code: string }>(
      `SELECT po.production_order_id, po.status, p.code AS partner_code
       FROM production_orders po
       JOIN partners p ON p.partner_id = po.partner_id
       WHERE po.return_request_id = $1
       LIMIT 1`,
      [input.returnRequestId],
    );
    if (existing.rows[0]) {
      return {
        productionOrderId: existing.rows[0].production_order_id,
        partnerCode: existing.rows[0].partner_code,
        status: existing.rows[0].status,
      };
    }

    const orderItems = await query<{
      order_item_id: string;
      quantity: number;
      sku: string;
      size: string;
      color: string;
      file_key: string;
      print_area: string;
    }>(
      `SELECT oi.order_item_id, oi.quantity, COALESCE(pv.sku, oi.sku_snapshot) AS sku,
              COALESCE(pv.size, oi.size_snapshot) AS size,
              COALESCE(pv.color, oi.color_snapshot) AS color,
              COALESCE(dv.file_key, oi.custom_file_key) AS file_key,
              CASE
                WHEN UPPER(COALESCE(oi.print_side, '')) IN ('MẶT SAU', 'BACK') THEN 'BACK'
                ELSE COALESCE(m.placement, 'FRONT')
              END AS print_area
       FROM order_items oi
       LEFT JOIN product_variants pv ON pv.variant_id = oi.variant_id
       LEFT JOIN products cp ON cp.product_id = pv.product_id
       LEFT JOIN design_versions dv ON dv.version_id = oi.design_version_id
       LEFT JOIN mockups m ON m.mockup_id = COALESCE(oi.mockup_id, cp.mockup_id)
       WHERE oi.order_id = $1`,
      [input.orderId],
    );
    if (orderItems.rows.length === 0) {
      throw new NotFoundError("ORDER_ITEMS_NOT_FOUND", `Đơn hàng ${input.orderId} không có sản phẩm để in lại.`);
    }

    const partnerRes = await query<{ partner_id: string; code: string }>(
      `SELECT partner_id, code FROM partners WHERE status = 'ACTIVE' ORDER BY priority ASC LIMIT 1`,
    );
    if (!partnerRes.rows[0]) {
      throw new NotFoundError("NO_ACTIVE_PARTNER", "Không có xưởng in nào đang hoạt động.");
    }
    const partner = partnerRes.rows[0];

    const productionOrderId = await withTransaction(async (client) => {
      const poRes = await client.query<{ production_order_id: string }>(
        `INSERT INTO production_orders (
           order_id, return_request_id, is_reprint, partner_id, status, retry_count
         ) VALUES ($1, $2, TRUE, $3, 'Pending', 0)
         RETURNING production_order_id`,
        [input.orderId, input.returnRequestId, partner.partner_id],
      );
      const poId = poRes.rows[0].production_order_id;

      for (const item of orderItems.rows) {
        if (!item.file_key) {
          throw new BadRequestError("PREFLIGHT_VALIDATION_FAILED", `Thiếu file in cho item ${item.order_item_id}.`);
        }
        await client.query(
          `INSERT INTO production_items (
             production_order_id, order_item_id, partner_sku, print_area, print_file_key, size, color, quantity
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [poId, item.order_item_id, item.sku, item.print_area, item.file_key, item.size, item.color, item.quantity],
        );
      }

      await client.query(
        `INSERT INTO production_status_history (
           production_order_id, from_status, to_status, source, note
         ) VALUES ($1, NULL, 'Pending', 'SYSTEM', $2)`,
        [poId, `Khởi tạo lệnh IN LẠI (REPRINT) theo khiếu nại đổi/trả (Lỗi: ${input.faultParty}).`],
      );

      return poId;
    });

    await this.dispatchQueue.add("dispatch", { productionOrderId, triggerSource: "AUTO" });
    return { productionOrderId, partnerCode: partner.code, status: "Pending" };
  }

  /** Core BullMQ Worker step: dispatch to active partner with 24h Signed URL + idempotency + retry policy. */
  // [Sequence S3 - Bước 7] Worker điều phối gửi lệnh in sang Cổng xưởng in (processDispatchJob -> adapter.sendOrder)
  async processDispatchJob(productionOrderId: string) {
    const poRes = await query<{
      production_order_id: string;
      order_id: string;
      order_code: string;
      order_status: string;
      shipping_address_snapshot: Record<string, unknown>;
      partner_id: string;
      partner_order_id: string | null;
      status: string;
      retry_count: number;
      last_error: string | null;
      partner_code: string;
      api_base_url: string;
      create_order_path: string;
      revoke_path: string;
      status_lookup_path: string | null;
      outbound_credential_encrypted: string | null;
    }>(
      `SELECT po.production_order_id, po.order_id, o.order_code, o.status AS order_status,
              o.shipping_address_snapshot, po.partner_id, po.partner_order_id, po.status,
              po.retry_count, po.last_error,
              p.code AS partner_code, p.api_base_url, p.create_order_path,
              p.revoke_path, p.status_lookup_path, p.outbound_credential_encrypted
       FROM production_orders po
       JOIN orders o ON o.order_id = po.order_id
       JOIN partners p ON p.partner_id = po.partner_id
       WHERE po.production_order_id = $1`,
      [productionOrderId],
    );
    const po = poRes.rows[0];
    if (!po) return;

    if (["Acknowledged", "InProduction", "Packed", "Revoked", "FailedFinal"].includes(po.status)) {
      return;
    }
    if (po.order_status === "Canceled" || po.order_status === "Refunded") {
      return;
    }

    const fromStatus = po.status;
    await query(
      `UPDATE production_orders SET status = 'Sending', updated_at = NOW() WHERE production_order_id = $1`,
      [productionOrderId],
    );
    await query(
      `INSERT INTO production_status_history (
         production_order_id, from_status, to_status, source, note
       ) VALUES ($1, $2, 'Sending', 'SYSTEM', $3)`,
      [productionOrderId, fromStatus, `Đang gửi lệnh sản xuất tới xưởng ${po.partner_code}`],
    );

    const adapter = this.adapterRegistry.get("TEECRAFT_CUSTOM");
    const timeoutMs = env.webhookTimeoutMs;
    const cred = po.outbound_credential_encrypted || "teecraft_demo_token";

    // On retries, look up status at factory first to prevent duplicate printing
    if (po.retry_count > 0) {
      const lookup = await adapter.lookupOrder(
        {
          apiBaseUrl: po.api_base_url,
          statusLookupPath: po.status_lookup_path,
          outboundCredential: cred,
        },
        po.partner_order_id || productionOrderId,
        Math.min(timeoutMs, 5000),
      );
      if (lookup.found && lookup.partnerOrderId) {
        const attemptRes = await query<{ next_attempt: number }>(
          `SELECT COALESCE(MAX(attempt_no), 0) + 1 AS next_attempt FROM webhook_logs WHERE production_order_id = $1 AND direction = 'OUTBOUND'`,
          [productionOrderId],
        );
        await query(
          `INSERT INTO webhook_logs (
             production_order_id, partner_id, direction, event_type, idempotency_key,
             request_payload, response_payload, http_status, attempt_no, status
           ) VALUES ($1, $2, 'OUTBOUND', 'LOOKUP_BEFORE_RETRY', $3, $4, $5, 200, $6, 'Success')`,
          [
            productionOrderId,
            po.partner_id,
            `lookup-${productionOrderId}-${attemptRes.rows[0].next_attempt}`,
            JSON.stringify({ lookupId: productionOrderId }),
            JSON.stringify(lookup.raw || {}),
            attemptRes.rows[0].next_attempt,
          ],
        );
        await query(
          `UPDATE production_orders
           SET status = 'Acknowledged', partner_order_id = $2, last_error = NULL, next_retry_at = NULL, updated_at = NOW()
           WHERE production_order_id = $1`,
          [productionOrderId, lookup.partnerOrderId],
        );
        await query(
          `INSERT INTO production_status_history (
             production_order_id, from_status, to_status, source, note
           ) VALUES ($1, 'Sending', 'Acknowledged', 'SYSTEM', 'Xưởng đã tiếp nhận đơn qua tra cứu trạng thái (tránh in trùng).')`,
          [productionOrderId],
        );
        return;
      }
    }

    const itemsRes = await query<{
      production_item_id: string;
      partner_sku: string;
      print_area: string;
      print_file_key: string;
      size: string;
      color: string;
      quantity: number;
      garment_key: string | null;
      fabric_key: string | null;
      gender_fit: string | null;
      blank_style_snapshot: string | null;
    }>(
      `SELECT pi.production_item_id, pi.partner_sku, pi.print_area, pi.print_file_key,
              pi.size, pi.color, pi.quantity,
              oi.garment_key, oi.fabric_key, oi.gender_fit, oi.blank_style_snapshot
       FROM production_items pi
       LEFT JOIN order_items oi ON oi.order_item_id = pi.order_item_id
       WHERE pi.production_order_id = $1`,
      [productionOrderId],
    );

    const itemsWithSignedUrls = await Promise.all(
      itemsRes.rows.map(async (item) => {
        const signed = await getSignedPrivateUrl(item.print_file_key, 86400); // Fresh 24h Signed URL (NFR-P3-02)
        return {
          production_item_id: item.production_item_id,
          partner_sku: item.partner_sku,
          print_area: item.print_area,
          size: item.size,
          color: item.color,
          garment_key: item.garment_key || "crew-tee",
          fabric_key: item.fabric_key || "compact-250",
          gender_fit: item.gender_fit || "Unisex",
          blank_style: item.blank_style_snapshot || "Áo thun Cổ tròn (Unisex)",
          quantity: item.quantity,
          print_file_url: signed.url,
          signed_url_expires_at: signed.expiresAt,
        };
      }),
    );

    const idempotencyKey = `teecraft-${productionOrderId}-${po.partner_code}`;
    const requestPayload = {
      production_order_id: productionOrderId,
      order_id: po.order_id,
      order_code: po.order_code,
      idempotency_key: idempotencyKey,
      shipping_address: po.shipping_address_snapshot,
      items: itemsWithSignedUrls,
    };

    // [Sequence S3 - Bước 7 -> 10] Gọi partner-adapter.ts -> Partner API gửi đơn kèm idempotencyKey và nhận phản hồi
    const result = await adapter.sendOrder(
      {
        partnerId: po.partner_id,
        apiBaseUrl: po.api_base_url,
        createOrderPath: po.create_order_path,
        outboundCredential: cred,
      },
      requestPayload,
      idempotencyKey,
      timeoutMs,
    );

    const attemptRes = await query<{ next_attempt: number }>(
      `SELECT COALESCE(MAX(attempt_no), 0) + 1 AS next_attempt FROM webhook_logs WHERE production_order_id = $1 AND direction = 'OUTBOUND'`,
      [productionOrderId],
    );
    const attemptNo = attemptRes.rows[0].next_attempt;

    if (result.ok) {
      const partnerOrderId = result.partnerOrderId || `PARTNER-${productionOrderId.slice(0, 8)}`;
      await query(
        `INSERT INTO webhook_logs (
           production_order_id, partner_id, direction, event_type, idempotency_key,
           request_payload, response_payload, http_status, attempt_no, status
         ) VALUES ($1, $2, 'OUTBOUND', 'CREATE_PRODUCTION_ORDER', $3, $4, $5, $6, $7, 'Success')`,
        [
          productionOrderId,
          po.partner_id,
          idempotencyKey,
          JSON.stringify(requestPayload),
          JSON.stringify(result.raw || {}),
          result.httpStatus,
          attemptNo,
        ],
      );

      // [Sequence S3 - Bước 11] Cập nhật trạng thái lệnh in sang Acknowledged & lưu lịch sử vào PostgreSQL
      await query(
        `UPDATE production_orders
         SET status = 'Acknowledged', partner_order_id = $2, last_error = NULL, next_retry_at = NULL, updated_at = NOW()
         WHERE production_order_id = $1`,
        [productionOrderId, partnerOrderId],
      );
      await query(
        `INSERT INTO production_status_history (
           production_order_id, from_status, to_status, source, note
         ) VALUES ($1, 'Sending', 'Acknowledged', 'SYSTEM', $2)`,
        [productionOrderId, `Xưởng ${po.partner_code} xác nhận tiếp nhận (Mã xưởng: ${partnerOrderId}).`],
      );
      return;
    }

    // Handle failure / retry policy (UC-F02)
    const isRetryable =
      result.httpStatus === 0 ||
      result.httpStatus === 408 ||
      result.httpStatus === 429 ||
      result.httpStatus >= 500;

    if (isRetryable && po.retry_count < 3) {
      const nextRetryCount = po.retry_count + 1;
      const delayMs = this.getEffectiveRetryDelayMs();
      const nextRetryAt = new Date(Date.now() + delayMs);

      await query(
        `INSERT INTO webhook_logs (
           production_order_id, partner_id, direction, event_type, idempotency_key,
           request_payload, response_payload, http_status, attempt_no, status
         ) VALUES ($1, $2, 'OUTBOUND', 'CREATE_PRODUCTION_ORDER', $3, $4, $5, $6, $7, 'PendingRetry')`,
        [
          productionOrderId,
          po.partner_id,
          `${idempotencyKey}-try-${attemptNo}`,
          JSON.stringify(requestPayload),
          JSON.stringify(result.raw || {}),
          result.httpStatus || 503,
          attemptNo,
        ],
      );

      await query(
        `UPDATE production_orders
         SET status = 'Retrying', retry_count = $2, next_retry_at = $3, last_error = $4, updated_at = NOW()
         WHERE production_order_id = $1`,
        [productionOrderId, nextRetryCount, nextRetryAt.toISOString(), result.error || `HTTP ${result.httpStatus}`],
      );

      await query(
        `INSERT INTO production_status_history (
           production_order_id, from_status, to_status, source, note
         ) VALUES ($1, 'Sending', 'Retrying', 'SYSTEM', $2)`,
        [productionOrderId, `Lỗi kết nối xưởng (${result.error}). Lên lịch retry tự động lần ${nextRetryCount}/3.`],
      );

      await this.dispatchQueue.add(
        "dispatch",
        { productionOrderId, triggerSource: "RETRY" },
        { delay: delayMs },
      );
      return;
    }

    // Non-retryable 4xx OR exhausted all 3 retries -> FailedFinal + DL-01 Ops Alert
    await query(
      `INSERT INTO webhook_logs (
         production_order_id, partner_id, direction, event_type, idempotency_key,
         request_payload, response_payload, http_status, attempt_no, status
       ) VALUES ($1, $2, 'OUTBOUND', 'CREATE_PRODUCTION_ORDER', $3, $4, $5, $6, $7, 'Failed')`,
      [
        productionOrderId,
        po.partner_id,
        `${idempotencyKey}-fail-${attemptNo}`,
        JSON.stringify(requestPayload),
        JSON.stringify(result.raw || {}),
        result.httpStatus || 500,
        attemptNo,
      ],
    );

    await query(
      `UPDATE production_orders
       SET status = 'FailedFinal', next_retry_at = NULL, last_error = $2, updated_at = NOW()
       WHERE production_order_id = $1`,
      [productionOrderId, result.error || `HTTP ${result.httpStatus}`],
    );
    await query(
      `INSERT INTO production_status_history (
         production_order_id, from_status, to_status, source, note
       ) VALUES ($1, 'Sending', 'FailedFinal', 'SYSTEM', $2)`,
      [productionOrderId, `Chuyển trạng thái FailedFinal (${result.error || result.httpStatus}). Cần Ops xử lý (DL-01).`],
    );
  }

  /** UC-F03: Secure Inbound Partner Callback (Timestamp <=300s, HMAC on rawBody, X-Event-Id Dedup, State Guard). */
  // [Sequence S3 - Bước 13] Xử lý webhook phản hồi tiến độ in từ Xưởng (handlePartnerCallback)
  async handlePartnerCallback(params: {
    headers: {
      eventId?: string;
      timestamp?: string;
      signature?: string;
    };
    rawBody: string;
    payload: Record<string, unknown>;
  }) {
    const eventId = params.headers.eventId?.trim();
    const tsHeader = params.headers.timestamp?.trim();
    const sigHeader = params.headers.signature?.trim();

    // [Sequence S3 - Nhánh alt 14b] Thiếu header / hết hạn ±300s -> từ chối 401
    if (!eventId || !tsHeader || !sigHeader) {
      throw new UnauthorizedError(
        "MISSING_WEBHOOK_HEADERS",
        "Thiếu header X-Event-Id, X-Timestamp hoặc X-Signature.",
      );
    }

    const tsSec = Number(tsHeader);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(tsSec) || Math.abs(nowSec - tsSec) > 300) {
      throw new UnauthorizedError(
        "WEBHOOK_TIMESTAMP_EXPIRED",
        "Timestamp webhook nằm ngoài cửa sổ an toàn ±300 giây (anti-replay).",
      );
    }

    const partnerOrderId =
      typeof params.payload.partner_order_id === "string" ? params.payload.partner_order_id : undefined;
    const rawPoIdInput =
      typeof params.payload.production_order_id === "string"
        ? params.payload.production_order_id.trim()
        : "";
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const productionOrderIdInput = uuidRegex.test(rawPoIdInput) ? rawPoIdInput : undefined;
    const nextStatus = typeof params.payload.status === "string" ? params.payload.status : "";

    const poLookup = await query<{
      production_order_id: string;
      order_id: string;
      order_code: string;
      partner_id: string;
      status: string;
      inbound_webhook_secret_encrypted: string | null;
    }>(
      `SELECT po.production_order_id, po.order_id, o.order_code, po.partner_id, po.status,
              p.inbound_webhook_secret_encrypted
       FROM production_orders po
       JOIN orders o ON o.order_id = po.order_id
       JOIN partners p ON p.partner_id = po.partner_id
       WHERE ($1::text IS NOT NULL AND po.partner_order_id = $1)
          OR ($2::uuid IS NOT NULL AND po.production_order_id = $2::uuid)
       LIMIT 1`,
      [partnerOrderId || null, productionOrderIdInput || null],
    );

    const secret =
      poLookup.rows[0]?.inbound_webhook_secret_encrypted || env.partnerWebhookSecret;
    const expectedSig = hmacSha256Hex(secret, `${tsHeader}.${params.rawBody}`);
    const cleanSig = sigHeader.replace(/^sha256=/i, "").toLowerCase();

    // [Sequence S3 - Nhánh alt 14b] Sai chữ ký HMAC-SHA256 -> từ chối 401
    if (!safeCompareHex(cleanSig, expectedSig.toLowerCase())) {
      throw new UnauthorizedError("INVALID_WEBHOOK_SIGNATURE", "Chữ ký HMAC-SHA256 không hợp lệ.");
    }

    // Idempotency Check on X-Event-Id (partial unique index uq_webhook_logs_inbound_event_id)
    // [Sequence S3 - Nhánh alt 14b] Sự kiện X-Event-Id bị lặp -> bỏ qua, trả 200 (duplicate: true)
    const dupRes = await query<{ webhook_log_id: string }>(
      `SELECT webhook_log_id FROM webhook_logs WHERE direction = 'INBOUND' AND event_id = $1 LIMIT 1`,
      [eventId],
    );
    if (dupRes.rows[0]) {
      return { accepted: true, duplicate: true, eventId };
    }

    const po = poLookup.rows[0];
    if (!po) {
      throw new NotFoundError("PRODUCTION_ORDER_NOT_FOUND", "Không tìm thấy lệnh sản xuất tương ứng.");
    }

    const payloadJson = JSON.stringify(params.payload || {});

    // Guard against Late Callback after Order Revoked (UC-F03)
    if (po.status === "Revoked") {
      await query(
        `INSERT INTO webhook_logs (
           production_order_id, partner_id, direction, event_type, event_id,
           request_payload, response_payload, http_status, attempt_no, status
         ) VALUES ($1, $2, 'INBOUND', 'PARTNER_STATUS_LATE_AFTER_REVOKE', $3, $4::jsonb, $5::jsonb, 200, 1, 'Failed')`,
        [
          po.production_order_id,
          po.partner_id,
          eventId,
          payloadJson,
          JSON.stringify({ ignored: true, reason: "ORDER_ALREADY_REVOKED" }),
        ],
      );
      return {
        accepted: true,
        ignored: true,
        reason: "ORDER_ALREADY_REVOKED",
        productionOrderId: po.production_order_id,
      };
    }

    // [Sequence S3 - Nhánh alt 14b] Trạng thái callback không hợp lệ -> từ chối 400
    if (!["Acknowledged", "InProduction", "Packed"].includes(nextStatus)) {
      throw new BadRequestError("INVALID_CALLBACK_STATUS", `Trạng thái callback ${nextStatus} không hợp lệ.`);
    }

    // Linear State Guard (Acknowledged -> InProduction -> Packed), block stale/backward callback
    const curRank = STATUS_RANK[po.status] ?? -1;
    const nextRank = STATUS_RANK[nextStatus] ?? -1;
    const validLinearJump =
      (nextStatus === "Acknowledged" && curRank <= STATUS_RANK.Acknowledged) ||
      (nextStatus === "InProduction" && ["Acknowledged", "Sending"].includes(po.status)) ||
      (nextStatus === "Packed" && po.status === "InProduction");

    if (nextRank <= curRank || !validLinearJump) {
      await query(
        `INSERT INTO webhook_logs (
           production_order_id, partner_id, direction, event_type, event_id,
           request_payload, response_payload, http_status, attempt_no, status
         ) VALUES ($1, $2, 'INBOUND', 'PARTNER_STATUS_STALE_IGNORED', $3, $4::jsonb, $5::jsonb, 200, 1, 'Failed')`,
        [
          po.production_order_id,
          po.partner_id,
          eventId,
          payloadJson,
          JSON.stringify({ ignored: true, currentStatus: po.status, requestedStatus: nextStatus }),
        ],
      );
      return {
        accepted: true,
        ignored: true,
        reason: "STALE_OR_NON_LINEAR_TRANSITION",
        currentStatus: po.status,
      };
    }

    const packedAt = nextStatus === "Packed" ? new Date().toISOString() : null;

    // [Sequence S3 - Nhánh alt 14a & 15a] Chữ ký hợp lệ & sự kiện mới -> ghi webhook_logs & cập nhật tiến độ in vào PostgreSQL
    await withTransaction(async (client) => {
      const current = await client.query(
        "SELECT status FROM production_orders WHERE production_order_id = $1 FOR UPDATE",
        [po.production_order_id],
      );
      if (current.rows[0]?.status !== po.status) {
        throw new ConflictError("STALE_PRODUCTION", "Tiến độ đã thay đổi. Vui lòng tải lại lệnh in.");
      }
      if (nextStatus === "InProduction") {
        await client.query(
          `UPDATE factory_revoke_requests SET decision = 'REJECT', decided_at = NOW()
           WHERE production_order_id = $1 AND decision IS NULL`,
          [po.production_order_id],
        );
      }
      await client.query(
        `INSERT INTO webhook_logs (
           production_order_id, partner_id, direction, event_type, event_id,
           request_payload, response_payload, http_status, attempt_no, status
         ) VALUES ($1, $2, 'INBOUND', $3, $4, $5::jsonb, $6::jsonb, 200, 1, 'Success')`,
        [
          po.production_order_id,
          po.partner_id,
          `PARTNER_${nextStatus.toUpperCase()}`,
          eventId,
          payloadJson,
          JSON.stringify({ updatedTo: nextStatus }),
        ],
      );

      await client.query(
        `UPDATE production_orders
         SET status = $2,
             partner_order_id = COALESCE(partner_order_id, $3),
             packed_at = COALESCE($4::timestamptz, packed_at),
             updated_at = NOW()
         WHERE production_order_id = $1`,
        [po.production_order_id, nextStatus, partnerOrderId || null, packedAt],
      );

      await client.query(
        `INSERT INTO production_status_history (
           production_order_id, from_status, to_status, source, note
         ) VALUES ($1, $2, $3, 'CALLBACK', $4)`,
        [
          po.production_order_id,
          po.status,
          nextStatus,
          typeof params.payload.note === "string"
            ? params.payload.note
            : `Xưởng cập nhật trạng thái -> ${nextStatus}`,
        ],
      );
    });

    if (nextStatus === "InProduction" || nextStatus === "Packed") {
      await this.orderProductionPort.syncProductionStatus(po.order_id, nextStatus);
    }

    if (nextStatus === "Packed") {
      eventBus.emit("production.order.packed", {
        productionOrderId: po.production_order_id,
        partnerOrderId: partnerOrderId || null,
        orderId: po.order_id,
        orderCode: po.order_code,
        packedAt: packedAt!,
      });
      await new Promise((r) => setTimeout(r, 80));
    }

    return {
      accepted: true,
      duplicate: false,
      productionOrderId: po.production_order_id,
      fromStatus: po.status,
      toStatus: nextStatus,
    };
  }

  async requestFactoryReview(orderId: string, userId: string, reason: string) {
    return withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT production_order_id, status, is_reprint FROM production_orders
         WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [orderId],
      );
      if (rows[0]?.status !== "Acknowledged" || rows[0].is_reprint) return false;
      await client.query(
        `INSERT INTO factory_revoke_requests (production_order_id, requested_by, reason)
         VALUES ($1, $2, $3) ON CONFLICT (production_order_id) DO NOTHING`,
        [rows[0].production_order_id, userId, reason.slice(0, 500)],
      );
      return true;
    });
  }

  async decideFactoryReview(orderId: string, productionId: string, userId: string, accept: boolean) {
    return withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT r.reason FROM production_orders po
         JOIN factory_revoke_requests r USING (production_order_id)
         JOIN orders o ON o.order_id = po.order_id
         WHERE po.production_order_id = $1 AND po.order_id = $2
           AND po.status = 'Acknowledged' AND r.decision IS NULL
           AND o.status NOT IN ('Shipping','Completed','Refunded','Canceled','Packed','InProduction')
         FOR UPDATE OF po, r, o`, [productionId, orderId],
      );
      if (!rows.length) {
        throw new ConflictError("NO_PENDING_REVOKE", "Yêu cầu đã xử lý hoặc lệnh in không còn chờ thu hồi.");
      }
      const status = accept ? "Revoked" : "InProduction";
      await client.query(
        `UPDATE factory_revoke_requests SET decision = $2, decided_by = $3, decided_at = NOW()
         WHERE production_order_id = $1`, [productionId, accept ? "ACCEPT" : "REJECT", userId],
      );
      await client.query(
        `UPDATE production_orders SET status = $2, next_retry_at = NULL, updated_at = NOW()
         WHERE production_order_id = $1`, [productionId, status],
      );
      await client.query(
        `INSERT INTO production_status_history (production_order_id, from_status, to_status, source, note)
         VALUES ($1, 'Acknowledged', $2, 'OPS', $3)`,
        [productionId, status, accept ? "Xưởng đồng ý thu hồi trước khi in." : "Xưởng xác nhận đã in, từ chối thu hồi."],
      );
      if (!accept) await this.orderProductionPort.syncProductionStatus(orderId, "InProduction");
      return String(rows[0].reason);
    });
  }

  /** UC-F05: 2-Phase Revoke against Print Factory (200 OK -> Revoked vs 409 ALREADY_PRINTING). */
  async revokeOrder(
    orderId: string,
    reason: string,
    actorLabel = "SYSTEM",
  ): Promise<{ revoked: boolean; productionOrderId?: string; status: string }> {
    const poRes = await query<{
      production_order_id: string;
      partner_id: string;
      partner_order_id: string | null;
      status: string;
      api_base_url: string;
      revoke_path: string;
      outbound_credential_encrypted: string | null;
    }>(
      `SELECT po.production_order_id, po.partner_id, po.partner_order_id, po.status,
              p.api_base_url, p.revoke_path, p.outbound_credential_encrypted
       FROM production_orders po
       JOIN partners p ON p.partner_id = po.partner_id
       WHERE po.order_id = $1
       ORDER BY po.created_at DESC
       LIMIT 1`,
      [orderId],
    );
    const po = poRes.rows[0];
    if (!po) {
      return { revoked: true, status: "NoProductionOrder" };
    }
    if (po.status === "Revoked") {
      return { revoked: true, productionOrderId: po.production_order_id, status: "Revoked" };
    }
    if (["InProduction", "Packed"].includes(po.status)) {
      return { revoked: false, productionOrderId: po.production_order_id, status: po.status };
    }
    if (["Pending", "Sending", "Retrying", "FailedFinal"].includes(po.status)) {
      const changed = await query(
        `UPDATE production_orders SET status = 'Revoked', next_retry_at = NULL, updated_at = NOW()
         WHERE production_order_id = $1 AND status = $2`,
        [po.production_order_id, po.status],
      );
      if (!changed.rowCount) throw new ConflictError("STALE_PRODUCTION", "Tiến độ đã thay đổi. Vui lòng tải lại.");
      await query(
        `INSERT INTO production_status_history (
           production_order_id, from_status, to_status, source, note
         ) VALUES ($1, $2, 'Revoked', 'SYSTEM', $3)`,
        [po.production_order_id, po.status, `Thu hồi nội bộ trước khi xưởng tiếp nhận (${reason}).`],
      );
      return { revoked: true, productionOrderId: po.production_order_id, status: "Revoked" };
    }

    // Phase 2: Accepted (Acknowledged) by Factory -> call Factory Revoke endpoint synchronously
    const adapter = this.adapterRegistry.get("TEECRAFT_CUSTOM");
    const result = await adapter.revokeOrder(
      {
        apiBaseUrl: po.api_base_url,
        revokePath: po.revoke_path,
        outboundCredential: po.outbound_credential_encrypted || "teecraft_demo_token",
      },
      po.partner_order_id || po.production_order_id,
      { reason, actor: actorLabel },
      env.webhookTimeoutMs,
    );

    const attemptRes = await query<{ next_attempt: number }>(
      `SELECT COALESCE(MAX(attempt_no), 0) + 1 AS next_attempt FROM webhook_logs WHERE production_order_id = $1 AND direction = 'OUTBOUND'`,
      [po.production_order_id],
    );

    await query(
      `INSERT INTO webhook_logs (
         production_order_id, partner_id, direction, event_type, idempotency_key,
         request_payload, response_payload, http_status, attempt_no, status
       ) VALUES ($1, $2, 'OUTBOUND', 'REVOKE_ORDER', $3, $4, $5, $6, $7, $8)`,
      [
        po.production_order_id,
        po.partner_id,
        `revoke-${po.production_order_id}-${crypto.randomUUID().slice(0, 8)}`,
        JSON.stringify({ reason, actorLabel }),
        JSON.stringify(result.raw || {}),
        result.httpStatus,
        attemptRes.rows[0].next_attempt,
        result.ok ? "Success" : "Failed",
      ],
    );

    if (result.ok) {
      const changed = await query(
        `UPDATE production_orders SET status = 'Revoked', updated_at = NOW()
         WHERE production_order_id = $1 AND status = 'Acknowledged'`,
        [po.production_order_id],
      );
      if (!changed.rowCount) throw new ConflictError("STALE_PRODUCTION", "Tiến độ đã thay đổi. Vui lòng tải lại.");
      await query(
        `UPDATE factory_revoke_requests SET decision = 'ACCEPT', decided_at = NOW()
         WHERE production_order_id = $1 AND decision IS NULL`, [po.production_order_id],
      );
      await query(
        `INSERT INTO production_status_history (
           production_order_id, from_status, to_status, source, note
         ) VALUES ($1, $2, 'Revoked', 'SYSTEM', $3)`,
        [po.production_order_id, po.status, `Xưởng đồng ý thu hồi lệnh in (${reason}).`],
      );
      return { revoked: true, productionOrderId: po.production_order_id, status: "Revoked" };
    }

    return {
      revoked: false,
      productionOrderId: po.production_order_id,
      status: result.httpStatus === 409 ? "InProduction" : po.status,
    };
  }

  /** UC-F08: Ops Manual Retry after reconciling FailedFinal order. */
  async manualRetry(productionOrderId: string, opsUserId: string, reconciliationNote: string) {
    if (!reconciliationNote?.trim()) {
      throw new BadRequestError("RECONCILIATION_REQUIRED", "Vui lòng ghi chú kết quả đối soát với xưởng trước khi retry.");
    }

    const { rows } = await query<{ status: string }>(
      `SELECT status FROM production_orders WHERE production_order_id = $1`,
      [productionOrderId],
    );
    if (!rows[0]) throw new NotFoundError("PRODUCTION_ORDER_NOT_FOUND", "Không tìm thấy lệnh sản xuất.");
    if (!["FailedFinal", "Retrying", "Pending"].includes(rows[0].status)) {
      throw new ConflictError("INVALID_RETRY_STATE", `Chỉ có thể Retry thủ công khi lệnh đang ở FailedFinal hoặc Retrying (hiện tại: ${rows[0].status}).`);
    }

    await query(
      `UPDATE production_orders
       SET status = 'Pending', retry_count = 0, next_retry_at = NULL, last_error = NULL, updated_at = NOW()
       WHERE production_order_id = $1`,
      [productionOrderId],
    );
    await query(
      `INSERT INTO production_status_history (
         production_order_id, from_status, to_status, source, note
       ) VALUES ($1, $2, 'Pending', 'OPS', $3)`,
      [productionOrderId, rows[0].status, `Ops (${opsUserId}) kích hoạt Manual Retry: ${reconciliationNote}`],
    );

    await this.processDispatchJob(productionOrderId);
    const updated = await query(
      `SELECT production_order_id, status, partner_order_id, last_error FROM production_orders WHERE production_order_id = $1`,
      [productionOrderId],
    );
    return updated.rows[0];
  }

  /** UC-F08: Ops Failover to Backup Print Partner after verifying no duplicate printing. */
  async failoverPartner(
    productionOrderId: string,
    newPartnerId: string,
    opsUserId: string,
    reconciliationNote: string,
  ) {
    if (!reconciliationNote?.trim()) {
      throw new BadRequestError("RECONCILIATION_REQUIRED", "Bắt buộc xác nhận đối soát xưởng cũ trước khi chuyển xưởng (Failover).");
    }

    const poRes = await query<{ status: string; partner_id: string }>(
      `SELECT status, partner_id FROM production_orders WHERE production_order_id = $1`,
      [productionOrderId],
    );
    if (!poRes.rows[0]) throw new NotFoundError("PRODUCTION_ORDER_NOT_FOUND", "Không tìm thấy lệnh sản xuất.");
    if (!["FailedFinal", "Retrying"].includes(poRes.rows[0].status)) {
      throw new ConflictError("INVALID_FAILOVER_STATE", "Chỉ cho phép Failover khi lệnh đang ở trạng thái lỗi.");
    }
    if (poRes.rows[0].partner_id === newPartnerId) {
      throw new BadRequestError("SAME_PARTNER", "Xưởng đích phải khác xưởng hiện tại.");
    }

    const partnerRes = await query<{ partner_id: string; name: string; code: string }>(
      `SELECT partner_id, name, code FROM partners WHERE partner_id = $1 AND status = 'ACTIVE'`,
      [newPartnerId],
    );
    if (!partnerRes.rows[0]) {
      throw new NotFoundError("PARTNER_NOT_FOUND", "Không tìm thấy xưởng đích đang hoạt động.");
    }

    await query(
      `UPDATE production_orders
       SET partner_id = $2, partner_order_id = NULL, status = 'Pending', retry_count = 0,
           next_retry_at = NULL, last_error = NULL, updated_at = NOW()
       WHERE production_order_id = $1`,
      [productionOrderId, newPartnerId],
    );
    await query(
      `INSERT INTO production_status_history (
         production_order_id, from_status, to_status, source, note
       ) VALUES ($1, $2, 'Pending', 'OPS', $3)`,
      [
        productionOrderId,
        poRes.rows[0].status,
        `Ops (${opsUserId}) chuyển xưởng sang ${partnerRes.rows[0].code}: ${reconciliationNote}`,
      ],
    );

    await this.processDispatchJob(productionOrderId);
    const updated = await query(
      `SELECT po.production_order_id, po.status, po.partner_id, p.code AS partner_code, po.partner_order_id, po.last_error
       FROM production_orders po JOIN partners p ON p.partner_id = po.partner_id
       WHERE po.production_order_id = $1`,
      [productionOrderId],
    );
    return updated.rows[0];
  }

  async getProductionPrintFiles(productionOrderId: string) {
    const poRes = await query<{ production_order_id: string; order_code: string }>(
      `SELECT po.production_order_id, o.order_code
       FROM production_orders po JOIN orders o ON o.order_id = po.order_id
       WHERE po.production_order_id = $1`,
      [productionOrderId],
    );
    const po = poRes.rows[0];
    if (!po) throw new NotFoundError("PRODUCTION_ORDER_NOT_FOUND", "Không tìm thấy lệnh sản xuất.");

    const itemsRes = await query<{
      production_item_id: string;
      partner_sku: string;
      size: string;
      color: string;
      quantity: number;
      print_area: string | null;
      print_file_key: string;
      title_snapshot: string;
    }>(
      `SELECT pi.production_item_id, pi.partner_sku, pi.size, pi.color, pi.quantity,
              pi.print_area, pi.print_file_key, oi.title_snapshot
       FROM production_items pi
       JOIN order_items oi ON oi.order_item_id = pi.order_item_id
       WHERE pi.production_order_id = $1`,
      [productionOrderId],
    );

    const files = await Promise.all(
      itemsRes.rows.map(async (it) => {
        const isExternal = /^https?:\/\//i.test(it.print_file_key);
        const signed = isExternal
          ? {
              url: it.print_file_key,
              expiresAt: new Date(Date.now() + 86400 * 1000).toISOString(),
            }
          : await getSignedPrivateUrl(it.print_file_key, 86400);
        return {
          productionItemId: it.production_item_id,
          title: it.title_snapshot,
          sku: it.partner_sku,
          color: it.color,
          size: it.size,
          quantity: it.quantity,
          printArea: it.print_area || "FRONT",
          fileKey: it.print_file_key,
          ...signed,
        };
      }),
    );

    return {
      productionOrderId: po.production_order_id,
      orderCode: po.order_code,
      files,
    };
  }

  async advanceProductionByOps(
    productionOrderId: string,
    nextStatus: "Acknowledged" | "InProduction" | "Packed",
    note?: string,
  ) {
    // [Sequence S3 - Nhánh alt 14b] Trạng thái callback không hợp lệ -> từ chối 400
    if (!["Acknowledged", "InProduction", "Packed"].includes(nextStatus)) {
      throw new BadRequestError("INVALID_NEXT_STATUS", "Trạng thái chuyển tiếp không hợp lệ.");
    }
    const poRes = await query<{
      production_order_id: string;
      partner_order_id: string | null;
      inbound_webhook_secret_encrypted: string | null;
    }>(
      `SELECT po.production_order_id, po.partner_order_id, p.inbound_webhook_secret_encrypted
       FROM production_orders po
       JOIN partners p ON p.partner_id = po.partner_id
       WHERE po.production_order_id = $1`,
      [productionOrderId],
    );
    const po = poRes.rows[0];
    if (!po) throw new NotFoundError("PRODUCTION_ORDER_NOT_FOUND", "Không tìm thấy lệnh sản xuất.");

    const eventId = `ops-fac-${crypto.randomUUID()}`;
    const ts = String(Math.floor(Date.now() / 1000));
    const payload = {
      production_order_id: po.production_order_id,
      partner_order_id: po.partner_order_id || `OPS-FAC-${po.production_order_id.slice(0, 8)}`,
      status: nextStatus,
      note:
        note?.trim() ||
        (nextStatus === "Acknowledged"
          ? "Xưởng đã kiểm tra file in 300 DPI và xác nhận tiếp nhận đơn."
          : nextStatus === "InProduction"
            ? "Xưởng đã đưa phôi áo vào chuyền in DTG."
            : "Đã hoàn tất in, kiểm tra chất lượng và đóng gói bàn giao 3PL."),
    };
    const rawBody = JSON.stringify(payload);
    const secret = po.inbound_webhook_secret_encrypted || env.partnerWebhookSecret;
    const signature = hmacSha256Hex(secret, `${ts}.${rawBody}`);

    return this.handlePartnerCallback({
      headers: { eventId, timestamp: ts, signature },
      rawBody,
      payload,
    });
  }

  async listProductionOrders(statusFilter?: string) {
    const params: unknown[] = [];
    let where = "";
    if (statusFilter && statusFilter !== "ALL") {
      params.push(statusFilter);
      where = `WHERE po.status = $1`;
    }
    const { rows } = await query(
      `SELECT po.production_order_id, po.order_id, po.is_reprint, o.order_code, o.status AS order_status,
              o.total_amount, o.shipping_address_snapshot,
              po.partner_id, p.name AS partner_name, p.code AS partner_code,
              po.partner_order_id, po.status, po.retry_count, po.next_retry_at, po.last_error,
              po.packed_at, po.created_at, po.updated_at, rr.reason AS revoke_reason,
              COALESCE(it.items, '[]'::json) AS items,
              COALESCE(hist.history, '[]'::json) AS history
       FROM production_orders po
       JOIN orders o ON o.order_id = po.order_id
       JOIN partners p ON p.partner_id = po.partner_id
       LEFT JOIN factory_revoke_requests rr ON rr.production_order_id = po.production_order_id
         AND rr.decision IS NULL AND po.status = 'Acknowledged'
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object(
           'title', oi.title_snapshot,
           'sku', pi.partner_sku,
           'color', pi.color,
           'size', pi.size,
           'quantity', pi.quantity,
           'printArea', COALESCE(pi.print_area, 'FRONT'),
           'printSide', oi.print_side,
           'blankStyle', oi.blank_style_snapshot,
           'fileKey', pi.print_file_key,
           'imageUrl', m.image_key
         )) AS items
         FROM production_items pi
         JOIN order_items oi ON oi.order_item_id = pi.order_item_id
         LEFT JOIN mockups m ON m.mockup_id = oi.mockup_id
         WHERE pi.production_order_id = po.production_order_id
       ) it ON TRUE
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object(
           'id', psh.history_id,
           'fromStatus', psh.from_status,
           'toStatus', psh.to_status,
           'source', psh.source,
           'note', psh.note,
           'createdAt', psh.created_at
         ) ORDER BY psh.created_at ASC) AS history
         FROM production_status_history psh
         WHERE psh.production_order_id = po.production_order_id
       ) hist ON TRUE
       ${where}
       ORDER BY (rr.production_order_id IS NOT NULL) DESC, po.created_at DESC`,
      params,
    );
    return rows;
  }

  async listWebhookLogs(productionOrderId?: string) {
    const params: unknown[] = [];
    let where = "";
    if (productionOrderId) {
      params.push(productionOrderId);
      where = `WHERE wl.production_order_id = $1`;
    }
    const { rows } = await query(
      `SELECT wl.webhook_log_id, wl.production_order_id, wl.direction, wl.event_type, wl.event_id,
              wl.idempotency_key, wl.http_status, wl.attempt_no, wl.status, wl.created_at,
              p.code AS partner_code
       FROM webhook_logs wl
       LEFT JOIN partners p ON p.partner_id = wl.partner_id
       ${where}
       ORDER BY wl.created_at DESC
       LIMIT 100`,
      params,
    );
    return rows;
  }

  async listPartners() {
    const { rows } = await query(
      `SELECT partner_id, name, code, api_base_url, priority, status, created_at
       FROM partners ORDER BY priority ASC`,
    );
    return rows;
  }
}
