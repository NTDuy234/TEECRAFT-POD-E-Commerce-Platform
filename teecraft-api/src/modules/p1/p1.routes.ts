import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { authenticate, optionalAuth, requireRoles, type AuthenticatedRequest } from "../../shared/auth.js";
import { BadRequestError } from "../../shared/errors.js";
import type { P1DesignerService } from "./p1.service.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }, // Let FileValidator return clean 422 > 20MB error
});

export function createP1Router(p1Service: P1DesignerService) {
  const router = Router();

  router.get("/designer/meta", optionalAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const includeCost = Boolean(req.user && ["ADMIN", "OPS"].includes(req.user.role));
      res.json(await p1Service.getMeta(includeCost));
    } catch (err) {
      next(err);
    }
  });

  router.get(
    "/designer/designs",
    authenticate,
    requireRoles("DESIGNER", "ADMIN"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const status = typeof req.query.status === "string" ? req.query.status : undefined;
        const rows = await p1Service.listDesignsForOwner(req.user!.userId, status);
        res.json({ items: rows });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/designer/earnings",
    authenticate,
    requireRoles("DESIGNER", "ADMIN"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(await p1Service.getDesignerEarnings(req.user!.userId));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/designer/designs/upload",
    authenticate,
    requireRoles("DESIGNER", "ADMIN"),
    upload.single("file"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        if (!req.file) {
          throw new BadRequestError("MISSING_FILE", "Vui lòng chọn tệp thiết kế (PNG hoặc SVG).");
        }
        const body = z
          .object({
            designId: z.string().uuid().optional(),
            title: z.string().min(2),
            description: z.string().optional(),
            categoryId: z.string().uuid(),
            license: z.string().optional(),
            tags: z.string().optional(),
            declaredDpi: z.coerce.number().optional(),
          })
          .parse(req.body);

        const result = await p1Service.uploadArtwork({
          userId: req.user!.userId,
          displayName: req.user!.fullName,
          fileBuffer: req.file.buffer,
          originalName: req.file.originalname,
          mimeType: req.file.mimetype,
          declaredDpi: body.declaredDpi,
          designId: body.designId,
          title: body.title,
          description: body.description,
          categoryId: body.categoryId,
          license: body.license,
          tags: body.tags ? body.tags.split(",") : undefined,
        });
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/designer/designs/:id/mockups",
    authenticate,
    requireRoles("DESIGNER", "ADMIN"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const body = z
          .object({
            blankProductId: z.string().uuid(),
            placement: z.enum(["FRONT", "BACK"]).default("FRONT"),
            color: z.string().min(1).default("Đen Classic"),
            scale: z.number().gt(0).lte(3).default(1),
            offsetX: z.number().default(0),
            offsetY: z.number().default(0),
            rotationDeg: z.number().default(0),
            isPrimary: z.boolean().optional(),
          })
          .parse(req.body);

        const out = await p1Service.saveMockup({
          userId: req.user!.userId,
          designId: String(req.params.id),
          ...body,
        });
        res.status(201).json(out);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/designer/designs/:id/submit",
    authenticate,
    requireRoles("DESIGNER", "ADMIN"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const body = z
          .object({
            basePrice: z.number().positive(),
            license: z.string().min(3),
          })
          .parse(req.body);
        const out = await p1Service.submitForApproval({
          userId: req.user!.userId,
          designId: String(req.params.id),
          ...body,
        });
        res.json(out);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    "/designer/designs/:id/signed-url",
    authenticate,
    requireRoles("DESIGNER", "ADMIN"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(await p1Service.getOwnerSignedFileUrl(req.user!.userId, String(req.params.id)));
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    "/designer/designs/:id",
    authenticate,
    requireRoles("DESIGNER", "ADMIN"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        res.json(
          await p1Service.deleteDraftDesign(
            req.user!.userId,
            req.user!.role,
            String(req.params.id),
          ),
        );
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/admin/catalog/scrape-preview",
    authenticate,
    requireRoles("ADMIN"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const body = z
          .object({
            url: z.string().max(1500).optional(),
            rawHtml: z.string().max(500000).optional(),
            limit: z.number().int().min(1).max(30).optional(),
            categorySlug: z.string().max(80).optional(),
          })
          .parse(req.body);
        res.json(await p1Service.scrapeCatalogPreview(body));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    "/admin/catalog/seed",
    authenticate,
    requireRoles("ADMIN"),
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const body = z
          .object({
            items: z
              .array(
                z.object({
                  title: z.string().min(2),
                  description: z.string().optional(),
                  categorySlug: z.string().optional(),
                  basePrice: z.number().positive(),
                  sourceUrl: z.string().min(1),
                  license: z.string().min(1),
                  imageUrl: z.string().url().optional(),
                  galleryImageUrls: z.array(z.string().url()).max(5).optional(),
                }),
              )
              .min(1)
              .max(50),
          })
          .parse(req.body);
        res.json(await p1Service.importSeedBatch(req.user!.userId, body.items));
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
