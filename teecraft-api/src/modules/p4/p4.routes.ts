import { Router, type Request } from "express";
import multer from "multer";
import { z } from "zod";
import { authenticate, requireRoles, type AuthenticatedRequest } from "../../shared/auth.js";
import type { P4AfterSalesService } from "./p4.service.js";

type RequestWithRawBody = Request & { rawBody?: string };

const evidenceUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 21 * 1024 * 1024 },
});

export function createP4Router(p4Service: P4AfterSalesService) {
  const router = Router();

  // UC-C06: Public OTP Order Tracking
  router.post("/track/request-otp", async (req, res, next) => {
    try {
      const result = await p4Service.requestTrackingOtp(
        String(req.body?.orderCode || ""),
        String(req.body?.email || ""),
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post("/track/verify-otp", async (req, res, next) => {
    try {
      const result = await p4Service.verifyTrackingOtp(
        String(req.body?.orderCode || ""),
        String(req.body?.email || ""),
        String(req.body?.otp || ""),
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Merged timeline for logged-in owner / Admin / Ops
  router.get("/orders/:orderId/timeline", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      const timeline = await p4Service.getMergedTimeline(String(req.params.orderId), {
        userId: req.user!.userId,
        role: req.user!.role,
      });
      res.json(timeline);
    } catch (err) {
      next(err);
    }
  });

  // UC-C07: Customer cancels order (2-phase Factory Revoke + Refund)
  router.post("/orders/:orderId/revoke", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      const result = await p4Service.revokeCustomerOrder(
        String(req.params.orderId),
        req.user!.userId,
        req.user!.role,
        req.body?.reason ? String(req.body.reason) : "CUSTOMER_CANCEL",
        req.body?.requestReview === true,
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post("/admin/factory/revoke-decision", authenticate, requireRoles("OPS", "ADMIN"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const body = z.object({ orderId: z.string().uuid(), productionId: z.string().uuid(), accept: z.boolean() }).parse(req.body);
        res.json(await p4Service.decideFactoryRevoke(body.orderId, body.productionId, req.user!.userId, req.user!.role, body.accept));
      } catch (err) { next(err); }
    });

  router.get("/admin/factory/earnings", authenticate, requireRoles("OPS", "ADMIN"), async (_req, res, next) => {
    try {
      res.json({ items: await p4Service.factoryEarnings() });
    } catch (err) { next(err); }
  });

  // UC-C08: Customer submits & views Return Requests
  router.get("/returns", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      const status = typeof req.query.status === "string" ? req.query.status : undefined;
      const isStaff = ["ADMIN", "OPS", "REVIEWER"].includes(req.user!.role);
      const items = await p4Service.listReturnRequests(status, isStaff ? undefined : req.user!.userId);
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/returns",
    authenticate,
    evidenceUpload.array("evidences", 5),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const files = (req.files as Express.Multer.File[] | undefined) || [];
        let evidenceKeys: Array<{
          fileKey: string;
          mediaType?: "IMAGE" | "VIDEO";
          mimeType?: string;
          sizeBytes?: number;
        }> = [];
        if (Array.isArray(req.body?.evidenceKeys)) {
          evidenceKeys = req.body.evidenceKeys;
        } else if (typeof req.body?.evidenceKeys === "string") {
          try {
            evidenceKeys = JSON.parse(req.body.evidenceKeys);
          } catch {
            // ignore
          }
        }

        const created = await p4Service.submitReturnRequest({
          customerId: req.user!.userId,
          orderId: String(req.body?.orderId || ""),
          orderItemId: req.body?.orderItemId ? String(req.body.orderItemId) : undefined,
          reasonCode: String(req.body?.reasonCode || ""),
          reasonDetail: String(req.body?.reasonDetail || ""),
          resolutionType: req.body?.resolutionType === "REPRINT" ? "REPRINT" : "REFUND",
          files: files.map((f) => ({
            originalname: f.originalname,
            mimetype: f.mimetype,
            buffer: f.buffer,
            size: f.size,
          })),
          evidenceKeys,
        });
        res.status(201).json(created);
      } catch (err) {
        next(err);
      }
    },
  );

  // UC-F04 / UC-F06: Ops & Reviewer Logistics + Returns Backoffice
  router.get(
    "/admin/shipments",
    authenticate,
    requireRoles("OPS", "ADMIN"),
    async (_req, res, next) => {
      try {
        const items = await p4Service.listShipments();
        res.json({ items });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/admin/shipments/:shipmentId/advance",
    authenticate,
    requireRoles("OPS", "ADMIN"),
    async (req, res, next) => {
      try {
        const nextStatus = String(req.body?.status || "");
        const location = typeof req.body?.location === "string" ? req.body.location : undefined;
        const description =
          typeof req.body?.description === "string" ? req.body.description : undefined;
        res.json(
          await p4Service.advanceShipmentByOps(
            String(req.params.shipmentId),
            nextStatus as "PickedUp" | "InTransit" | "Delivered" | "DeliveryFailed",
            location,
            description,
          ),
        );
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/admin/shipments/:shipmentId/reship",
    authenticate,
    requireRoles("OPS", "ADMIN"),
    async (req, res, next) => {
      try {
        const faultParty = String(req.body?.faultParty || "CARRIER") as
          | "CUSTOMER"
          | "CARRIER"
          | "FACTORY"
          | "DESIGNER_TEECRAFT";
        res.json(
          await p4Service.reshipFailedShipmentByOps(String(req.params.shipmentId), faultParty),
        );
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/admin/returns",
    authenticate,
    requireRoles("OPS", "REVIEWER", "ADMIN"),
    async (req, res, next) => {
      try {
        const status = typeof req.query.status === "string" ? req.query.status : undefined;
        const items = await p4Service.listReturnRequests(status);
        res.json({ items });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/admin/returns/evidence/:evidenceId/signed-url",
    authenticate,
    requireRoles("OPS", "REVIEWER", "ADMIN"),
    async (req, res, next) => {
      try {
        const signed = await p4Service.getReturnEvidenceSignedUrl(String(req.params.evidenceId));
        res.json(signed);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/admin/returns/:returnRequestId/decision",
    authenticate,
    requireRoles("OPS", "REVIEWER", "ADMIN"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const result = await p4Service.decideReturnRequest({
          returnRequestId: String(req.params.returnRequestId),
          reviewerUserId: req.user!.userId,
          decision: req.body?.decision === "REJECT" ? "REJECT" : "APPROVE",
          faultParty: req.body?.faultParty,
          resolutionType: req.body?.resolutionType,
          refundType: req.body?.refundType,
          refundAmount: req.body?.refundAmount ? Number(req.body.refundAmount) : undefined,
          rejectReason: req.body?.rejectReason,
        });
        res.json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  // UC-F09: Finance & Escrow T+7 / Payouts / Partner Settlements
  router.get(
    "/admin/finance/overview",
    authenticate,
    requireRoles("OPS", "ADMIN"),
    async (_req, res, next) => {
      try {
        res.json(await p4Service.getFinanceOverview());
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/admin/finance/release-escrow",
    authenticate,
    requireRoles("OPS", "ADMIN"),
    async (req, res, next) => {
      try {
        const asOf = typeof req.body?.asOf === "string" ? req.body.asOf : undefined;
        res.json(await p4Service.releaseEscrowT7(asOf));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/admin/finance/payouts/run",
    authenticate,
    requireRoles("OPS", "ADMIN"),
    async (req, res, next) => {
      try {
        const periodMonth =
          typeof req.body?.periodMonth === "string" ? req.body.periodMonth : undefined;
        res.json(await p4Service.runMonthlyDesignerPayouts(periodMonth));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/admin/finance/payouts/:payoutId/pay",
    authenticate,
    requireRoles("OPS", "ADMIN"),
    async (req, res, next) => {
      try {
        const bankRef = typeof req.body?.bankRef === "string" ? req.body.bankRef : undefined;
        const payout = await p4Service.markDesignerPayoutPaid(String(req.params.payoutId), bankRef);
        res.json({ payout });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/admin/finance/settlements",
    authenticate,
    requireRoles("OPS", "ADMIN"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const row = await p4Service.createPartnerSettlement({
          partnerType: req.body?.partnerType === "CARRIER" ? "CARRIER" : "FACTORY",
          partnerCode: String(req.body?.partnerCode || "COOLXPRINT"),
          periodStart: String(req.body?.periodStart || "2026-12-01"),
          periodEnd: String(req.body?.periodEnd || "2026-12-31"),
          approvedByUserId: req.user!.userId,
        });
        res.json({ settlement: row });
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/admin/finance/settlements/:settlementId/advance",
    authenticate,
    requireRoles("OPS", "ADMIN"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const settlement = await p4Service.advancePartnerSettlement(
          String(req.params.settlementId),
          req.user!.userId,
        );
        res.json({ settlement });
      } catch (err) {
        next(err);
      }
    },
  );

  // Inbound 3PL Webhook Callback (HMAC + Timestamp + EventId Idempotency)
  router.post("/3pl/callback", async (req: RequestWithRawBody, res, next) => {
    try {
      const rawBody = req.rawBody ?? JSON.stringify(req.body || {});
      const result = await p4Service.handle3plCallback({
        headers: {
          eventId: req.header("x-event-id"),
          timestamp: req.header("x-timestamp"),
          signature: req.header("x-signature"),
        },
        rawBody,
        payload: (req.body || {}) as Record<string, unknown>,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
