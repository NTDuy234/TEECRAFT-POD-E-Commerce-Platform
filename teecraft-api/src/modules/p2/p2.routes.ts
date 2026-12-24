import { Router } from "express";
import { z } from "zod";
import { authenticate, requireRoles, type AuthenticatedRequest } from "../../shared/auth.js";
import type { P2StorefrontService } from "./p2.service.js";

export function createP2Router(p2Service: P2StorefrontService) {
  const router = Router();

  // Auth & NĐ 13/2023
  router.post("/auth/register", async (req, res, next) => {
    try {
      const body = z
        .object({
          email: z.string().email(),
          phone: z.string().optional(),
          fullName: z.string().min(2),
          password: z.string().min(6),
          consentNd13: z.boolean(),
          roleCode: z.enum(["CUSTOMER", "DESIGNER"]).optional(),
        })
        .parse(req.body);
      res.status(201).json(await p2Service.register(body));
    } catch (err) {
      next(err);
    }
  });

  router.post("/auth/login", async (req, res, next) => {
    try {
      const body = z
        .object({
          email: z.string().email(),
          password: z.string().min(1),
        })
        .parse(req.body);
      res.json(await p2Service.login(body.email, body.password));
    } catch (err) {
      next(err);
    }
  });

  router.get("/auth/me", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({ user: await p2Service.getAuthProfile(req.user!.userId) });
    } catch (err) {
      next(err);
    }
  });

  router.patch("/auth/profile", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = z
        .object({
          fullName: z.string().min(2),
          phone: z.string().max(20).optional(),
        })
        .parse(req.body);
      res.json(await p2Service.updateProfile(req.user!.userId, body));
    } catch (err) {
      next(err);
    }
  });

  router.post("/auth/change-password", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = z
        .object({
          currentPassword: z.string().min(1),
          newPassword: z.string().min(6),
        })
        .parse(req.body);
      res.json(await p2Service.changePassword(req.user!.userId, body.currentPassword, body.newPassword));
    } catch (err) {
      next(err);
    }
  });

  router.post("/auth/send-verify-email", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(await p2Service.sendEmailVerificationOtp(req.user!.userId));
    } catch (err) {
      next(err);
    }
  });

  router.post("/auth/verify-email", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = z.object({ otp: z.string().length(6) }).parse(req.body);
      res.json(await p2Service.verifyEmailOtp(req.user!.userId, body.otp));
    } catch (err) {
      next(err);
    }
  });

  router.post("/auth/forgot-password", async (req, res, next) => {
    try {
      const body = z.object({ email: z.string().email() }).parse(req.body);
      res.json(await p2Service.requestPasswordResetOtp(body.email));
    } catch (err) {
      next(err);
    }
  });

  router.post("/auth/reset-password", async (req, res, next) => {
    try {
      const body = z
        .object({
          email: z.string().email(),
          otp: z.string().length(6),
          newPassword: z.string().min(6),
        })
        .parse(req.body);
      res.json(await p2Service.resetPasswordWithOtp(body));
    } catch (err) {
      next(err);
    }
  });

  router.get("/addresses", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({ items: await p2Service.listAddresses(req.user!.userId) });
    } catch (err) {
      next(err);
    }
  });

  router.post("/addresses", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = z
        .object({
          recipientName: z.string().min(2),
          phone: z.string().min(8),
          streetAddress: z.string().min(3),
          ward: z.string().min(1).default("Phường 1"),
          district: z.string().min(2),
          province: z.string().min(2),
          isDefault: z.boolean().optional(),
        })
        .parse(req.body);
      res.status(201).json(await p2Service.addAddress(req.user!.userId, body));
    } catch (err) {
      next(err);
    }
  });

  router.put("/addresses/:id", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = z
        .object({
          recipientName: z.string().min(2),
          phone: z.string().min(8),
          streetAddress: z.string().min(3),
          ward: z.string().min(1).default("Phường 1"),
          district: z.string().min(2),
          province: z.string().min(2),
          isDefault: z.boolean().optional(),
        })
        .parse(req.body);
      res.json(await p2Service.updateAddress(req.user!.userId, String(req.params.id), body));
    } catch (err) {
      next(err);
    }
  });

  router.delete("/addresses/:id", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(await p2Service.deleteAddress(req.user!.userId, String(req.params.id)));
    } catch (err) {
      next(err);
    }
  });

  router.patch("/addresses/:id/default", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(await p2Service.setDefaultAddress(req.user!.userId, String(req.params.id)));
    } catch (err) {
      next(err);
    }
  });

  // Catalog, Reviews & Wishlist
  router.get("/shop/artists", async (_req, res, next) => {
    try {
      res.json(await p2Service.listShopArtists());
    } catch (err) {
      next(err);
    }
  });

  router.get("/shop/products", async (req, res, next) => {
    try {
      const q = req.query;
      res.json(
        await p2Service.listShopProducts({
          search: typeof q.search === "string" ? q.search : undefined,
          category: typeof q.category === "string" ? q.category : undefined,
          artist: typeof q.artist === "string" ? q.artist : undefined,
          color: typeof q.color === "string" ? q.color : undefined,
          size: typeof q.size === "string" ? q.size : undefined,
          garment: typeof q.garment === "string" ? q.garment : undefined,
          minPrice: q.minPrice ? Number(q.minPrice) : undefined,
          maxPrice: q.maxPrice ? Number(q.maxPrice) : undefined,
          minRating: q.minRating ? Number(q.minRating) : undefined,
          colorTone: typeof q.colorTone === "string" ? q.colorTone : undefined,
          placement: typeof q.placement === "string" ? q.placement : undefined,
          fabric: typeof q.fabric === "string" ? q.fabric : undefined,
          printTech: typeof q.printTech === "string" ? q.printTech : undefined,
          bestseller: q.bestseller === "true" || q.bestseller === "1",
          sort: typeof q.sort === "string" ? q.sort : undefined,
          page: q.page ? Number(q.page) : 1,
          pageSize: q.pageSize ? Number(q.pageSize) : 24,
        }),
      );
    } catch (err) {
      next(err);
    }
  });

  router.get("/shop/products/:id", async (req, res, next) => {
    try {
      res.json(await p2Service.getProductDetail(String(req.params.id)));
    } catch (err) {
      next(err);
    }
  });

  router.get("/shop/products/:id/garment-mockups", async (req, res, next) => {
    try {
      if (req.query.all === "1" || req.query.all === "true") {
        res.json(await p2Service.getProductAllGarmentMockups(String(req.params.id)));
        return;
      }
      const garment = typeof req.query.garment === "string" ? req.query.garment : "crew-tee";
      const gender = typeof req.query.gender === "string" ? req.query.gender : undefined;
      res.json(
        await p2Service.getProductGarmentMockups(String(req.params.id), garment, gender),
      );
    } catch (err) {
      next(err);
    }
  });

  router.get("/shop/products/:id/reviews", async (req, res, next) => {
    try {
      res.json(await p2Service.listProductReviews(String(req.params.id)));
    } catch (err) {
      next(err);
    }
  });

  router.post("/shop/products/:id/reviews", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = z
        .object({
          rating: z.number().int().min(1).max(5),
          comment: z.string().min(5).max(1500),
        })
        .parse(req.body);
      res.status(201).json(
        await p2Service.upsertProductReview(req.user!.userId, String(req.params.id), body),
      );
    } catch (err) {
      next(err);
    }
  });

  router.get("/wishlist", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(await p2Service.getWishlist(req.user!.userId));
    } catch (err) {
      next(err);
    }
  });

  router.post("/wishlist/toggle", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = z.object({ productId: z.string().uuid() }).parse(req.body);
      res.json(await p2Service.toggleWishlist(req.user!.userId, body.productId));
    } catch (err) {
      next(err);
    }
  });

  // Cart
  router.get("/cart", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(await p2Service.getCart(req.user!.userId));
    } catch (err) {
      next(err);
    }
  });

  router.post("/cart/items", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = z
        .object({
          variantId: z.string().uuid(),
          quantity: z.number().int().min(1).max(99).default(1),
          garmentKey: z.string().max(40).optional(),
          fabricKey: z.string().max(40).optional(),
          genderFit: z.enum(["Unisex", "Nam", "Nữ"]).optional(),
          printSide: z.enum(["Mặt trước", "Mặt sau"]).optional(),
          blankStyle: z.string().max(200).optional(),
        })
        .parse(req.body);
      res.status(201).json(
        await p2Service.addToCart(req.user!.userId, body.variantId, body.quantity, {
          garmentKey: body.garmentKey,
          fabricKey: body.fabricKey,
          genderFit: body.genderFit,
          printSide: body.printSide,
          blankStyle: body.blankStyle,
        }),
      );
    } catch (err) {
      next(err);
    }
  });

  router.patch("/cart/items/:id", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = z.object({ quantity: z.number().int().min(1).max(99) }).parse(req.body);
      res.json(await p2Service.updateCartItem(req.user!.userId, String(req.params.id), body.quantity));
    } catch (err) {
      next(err);
    }
  });

  router.delete("/cart/items/:id", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(await p2Service.removeCartItem(req.user!.userId, String(req.params.id)));
    } catch (err) {
      next(err);
    }
  });

  router.delete("/cart", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json(await p2Service.clearCart(req.user!.userId));
    } catch (err) {
      next(err);
    }
  });

  // Checkout & Payments
  router.get("/shipping/quote", async (req, res, next) => {
    try {
      const province = typeof req.query.province === "string" ? req.query.province : "";
      const subtotal = Math.max(0, Number(req.query.subtotal || 0));
      const shippingMethod =
        String(req.query.method || "STANDARD").toUpperCase() === "EXPRESS" ? "EXPRESS" : "STANDARD";
      res.json(p2Service.quoteShippingFee({ province, subtotal, shippingMethod }));
    } catch (err) {
      next(err);
    }
  });

  router.post("/checkout", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = z
        .object({
          addressId: z.string().uuid(),
          shippingMethod: z.enum(["STANDARD", "EXPRESS"]).default("STANDARD"),
          paymentGateway: z.enum(["VNPAY", "MOMO", "VIETQR", "COD"]).default("VNPAY"),
          policyAccepted: z.boolean(),
          couponCode: z.string().max(40).optional(),
        })
        .parse(req.body);
      res.status(201).json(await p2Service.checkout(req.user!.userId, body));
    } catch (err) {
      next(err);
    }
  });

  router.post("/payments/vietqr/webhook", async (req, res, next) => {
    try {
      const tokenHeader = String(
        req.header("authorization") || req.header("x-webhook-token") || "",
      );
      const raw = req.body as Record<string, unknown>;
      // Support both SePay flat payload and Casso { data: [...] } envelope
      const cassoEntry = Array.isArray(raw?.data) ? (raw.data[0] as Record<string, unknown>) : null;
      const item = cassoEntry || raw || {};
      const result = await p2Service.handleVietQrBankWebhook({
        token: tokenHeader,
        transactionId: String(
          item.id || item.referenceCode || item.tid || `vq-${Date.now()}`,
        ),
        content: String(item.content || item.description || item.orderCode || ""),
        transferAmount: Number(item.transferAmount ?? item.amount ?? 0),
        bankGateway: String(item.gateway || item.bankSubAccId || "Vietcombank"),
        rawPayload: raw,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post("/payments/ipn", async (req, res, next) => {
    try {
      const body = z
        .object({
          orderCode: z.string().min(1),
          gatewayTxnId: z.string().min(1),
          amount: z.number().positive(),
          status: z.enum(["Success", "Failed", "Timeout"]),
          gateway: z.string().optional(),
          signature: z.string().min(1),
        })
        .parse(req.body);
      res.json(await p2Service.handlePaymentIpn({ ...body, rawPayload: req.body }));
    } catch (err) {
      next(err);
    }
  });

  router.post("/payments/sandbox/trigger", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = z
        .object({
          orderCode: z.string().min(1),
          outcome: z.enum(["Success", "Failed", "Timeout"]),
          gateway: z.string().optional(),
        })
        .parse(req.body);
      res.json(
        await p2Service.triggerSandboxOutcome({
          ...body,
          actorUserId: req.user!.userId,
          actorRole: req.user!.role,
        }),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post("/orders/:id/retry-payment", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = z
        .object({
          gateway: z.enum(["VNPAY", "MOMO", "VIETQR", "COD"]).optional(),
          gatewayCode: z.enum(["VNPAY", "MOMO", "VIETQR", "COD"]).optional(),
        })
        .parse(req.body || {});
      const chosenGw = body.gateway || body.gatewayCode || "VNPAY";
      res.json(
        await p2Service.retryFailedPayment(req.user!.userId, String(req.params.id), chosenGw),
      );
    } catch (err) {
      next(err);
    }
  });

  router.get("/orders/mine", authenticate, async (req: AuthenticatedRequest, res, next) => {
    try {
      res.json({ items: await p2Service.listCustomerOrders(req.user!.userId) });
    } catch (err) {
      next(err);
    }
  });

  // Admin Orders & Catalog Variants (FR-F-12: block CUSTOMER -> HTTP 403)
  router.get(
    "/admin/orders",
    authenticate,
    requireRoles("ADMIN", "OPS"),
    async (req, res, next) => {
      try {
        const status = typeof req.query.status === "string" ? req.query.status : undefined;
        res.json({ items: await p2Service.listAdminOrders(status) });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/admin/variants",
    authenticate,
    requireRoles("ADMIN", "OPS"),
    async (_req, res, next) => {
      try {
        res.json({ items: await p2Service.listAdminVariants() });
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    "/admin/variants/:id",
    authenticate,
    requireRoles("ADMIN", "OPS"),
    async (req, res, next) => {
      try {
        const body = z
          .object({
            isAvailable: z.boolean().optional(),
            stock: z.number().int().min(0).optional(),
          })
          .parse(req.body);
        res.json(await p2Service.updateVariant(String(req.params.id), body));
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
