import { Router, type Request } from "express";
import { authenticate, requireRoles, type AuthenticatedRequest } from "../../shared/auth.js";
import type { P3FulfillmentService } from "./p3.service.js";

type RequestWithRawBody = Request & { rawBody?: string };

export function createP3Router(p3Service: P3FulfillmentService) {
  const router = Router();

  // UC-F01: Moderation Queue & Actions (Reviewer / Admin)
  router.get(
    "/admin/review/designs",
    authenticate,
    requireRoles("REVIEWER", "ADMIN"),
    async (req, res, next) => {
      try {
        const status = typeof req.query.status === "string" ? req.query.status : undefined;
        const items = await p3Service.listApprovalQueue(status);
        res.json({ items });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/admin/review/logs",
    authenticate,
    requireRoles("REVIEWER", "ADMIN"),
    async (_req, res, next) => {
      try {
        const items = await p3Service.listApprovalLogs();
        res.json({ items });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/admin/review/designs/:approvalId/signed-url",
    authenticate,
    requireRoles("REVIEWER", "ADMIN"),
    async (req, res, next) => {
      try {
        const data = await p3Service.getReviewSignedUrl(String(req.params.approvalId));
        res.json(data);
      } catch (err) {
        next(err);
      }
    },
  );

  // [Sequence S3 - Bước 1 & 2] Kiểm duyệt / Ops gửi yêu cầu duyệt thiết kế (/approve) -> gọi p3Service.approveDesign()
  router.post(
    "/admin/review/designs/:approvalId/approve",
    authenticate,
    requireRoles("REVIEWER", "ADMIN"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const result = await p3Service.approveDesign({
          approvalId: String(req.params.approvalId),
          reviewerUserId: req.user!.userId,
          checklist: req.body?.checklist || {},
          note: req.body?.note,
        });
        // [Sequence S3 - Bước 5] Trả kết quả duyệt thành công về Kiểm duyệt / Ops
        res.json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/admin/review/designs/:approvalId/reject",
    authenticate,
    requireRoles("REVIEWER", "ADMIN"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const result = await p3Service.rejectDesign({
          approvalId: String(req.params.approvalId),
          reviewerUserId: req.user!.userId,
          reasonCode: String(req.body?.reasonCode || ""),
          reasonDetail: String(req.body?.reasonDetail || ""),
          checklist: req.body?.checklist,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/admin/review/designs/:designId/takedown",
    authenticate,
    requireRoles("REVIEWER", "ADMIN"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const result = await p3Service.takedownDesign({
          designId: String(req.params.designId),
          reviewerUserId: req.user!.userId,
          reasonCode: String(req.body?.reasonCode || "COPYRIGHT_INFRINGEMENT"),
          reasonDetail: String(req.body?.reasonDetail || ""),
          evidenceUrl: req.body?.evidenceUrl,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  // UC-F02 / UC-F08: Production Orders & Partner Failover (Ops / Admin)
  router.get(
    "/admin/production/orders",
    authenticate,
    requireRoles("OPS", "ADMIN"),
    async (req, res, next) => {
      try {
        const status = typeof req.query.status === "string" ? req.query.status : undefined;
        const items = await p3Service.listProductionOrders(status);
        res.json({ items });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/admin/production/:productionOrderId/signed-url",
    authenticate,
    requireRoles("OPS", "ADMIN"),
    async (req, res, next) => {
      try {
        res.json(await p3Service.getProductionPrintFiles(String(req.params.productionOrderId)));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/admin/production/:productionOrderId/advance",
    authenticate,
    requireRoles("OPS", "ADMIN"),
    async (req, res, next) => {
      try {
        const nextStatus = String(req.body?.status || "");
        const note = typeof req.body?.note === "string" ? req.body.note : undefined;
        res.json(
          await p3Service.advanceProductionByOps(
            String(req.params.productionOrderId),
            nextStatus as "Acknowledged" | "InProduction" | "Packed",
            note,
          ),
        );
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/admin/orders/:orderId/dispatch",
    authenticate,
    requireRoles("OPS", "ADMIN"),
    async (req, res, next) => {
      try {
        res.json(await p3Service.createAndEnqueueProductionOrder(String(req.params.orderId)));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/admin/production/:productionOrderId/retry",
    authenticate,
    requireRoles("OPS", "ADMIN"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const updated = await p3Service.manualRetry(
          String(req.params.productionOrderId),
          req.user!.userId,
          String(req.body?.note || req.body?.reconciliationNote || ""),
        );
        res.json({ order: updated });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/admin/production/:productionOrderId/failover",
    authenticate,
    requireRoles("OPS", "ADMIN"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const updated = await p3Service.failoverPartner(
          String(req.params.productionOrderId),
          String(req.body?.newPartnerId || ""),
          req.user!.userId,
          String(req.body?.reconciliationNote || req.body?.note || ""),
        );
        res.json({ order: updated });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/admin/webhooks",
    authenticate,
    requireRoles("OPS", "ADMIN"),
    async (req, res, next) => {
      try {
        const productionOrderId =
          typeof req.query.productionOrderId === "string" ? req.query.productionOrderId : undefined;
        const items = await p3Service.listWebhookLogs(productionOrderId);
        res.json({ items });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/admin/partners",
    authenticate,
    requireRoles("OPS", "ADMIN"),
    async (_req, res, next) => {
      try {
        const items = await p3Service.listPartners();
        res.json({ items });
      } catch (err) {
        next(err);
      }
    },
  );

  // UC-F03: Inbound Print Factory Callback (HMAC + Anti-Replay + Idempotency + State Guard)
  // [Sequence S3 - Bước 12 & 13] Xưởng in (Partner API) báo tiến độ qua /api/partner/callback -> gọi p3Service.handlePartnerCallback()
  router.post("/partner/callback", async (req: RequestWithRawBody, res, next) => {
    try {
      const rawBody = req.rawBody ?? JSON.stringify(req.body || {});
      const result = await p3Service.handlePartnerCallback({
        headers: {
          eventId: req.header("x-event-id"),
          timestamp: req.header("x-timestamp"),
          signature: req.header("x-signature"),
        },
        rawBody,
        payload: (req.body || {}) as Record<string, unknown>,
      });
      // [Sequence S3 - Bước 15a] Xác nhận đã tiếp nhận callback thành công (HTTP 200)
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
