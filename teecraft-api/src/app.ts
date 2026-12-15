import cors from "cors";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import dns from "node:dns/promises";
import net from "node:net";
import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { ZodError } from "zod";
import { env } from "./config/env.js";
import { query } from "./infra/db.js";
import { redis } from "./infra/redis.js";
import { createP1Router } from "./modules/p1/p1.routes.js";
import { P1DesignerService } from "./modules/p1/p1.service.js";
import { createP2Router } from "./modules/p2/p2.routes.js";
import { P2StorefrontService } from "./modules/p2/p2.service.js";
import { createP3Router } from "./modules/p3/p3.routes.js";
import { P3FulfillmentService } from "./modules/p3/p3.service.js";
import { createP4Router } from "./modules/p4/p4.routes.js";
import { P4AfterSalesService } from "./modules/p4/p4.service.js";
import { AppError } from "./shared/errors.js";

export type AppContainer = {
  app: express.Express;
  p1Service: P1DesignerService;
  p2Service: P2StorefrontService;
  p3Service: P3FulfillmentService;
  p4Service: P4AfterSalesService;
};

export function createApp(): AppContainer {
  const p2Service = new P2StorefrontService();
  const p3Service = new P3FulfillmentService(p2Service, p2Service);
  const p1Service = new P1DesignerService(p3Service, p2Service);
  const p4Service = new P4AfterSalesService(p3Service, p2Service, p2Service, p2Service, p3Service);

  const app = express();
  app.set("trust proxy", 1);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    }),
  );
  app.use(
    cors({
      origin: (origin, callback) => {
        if (
          !origin ||
          env.corsOrigins.includes(origin) ||
          (!env.isProd && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin))
        ) {
          return callback(null, true);
        }
        return callback(new AppError(403, "CORS_FORBIDDEN", "Origin không được phép truy cập API."));
      },
      credentials: true,
    }),
  );
  app.use(
    express.json({
      limit: "2mb",
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString("utf8");
      },
    }),
  );

  const makeRateLimiter = (max: number, windowMs: number, message: string) =>
    rateLimit({
      windowMs,
      max,
      standardHeaders: true,
      legacyHeaders: false,
      handler: (_req, res) => {
        res.status(429).json({ error: { code: "RATE_LIMITED", message } });
      },
    });

  const authLimiter = makeRateLimiter(
    env.rateLimitAuthMax,
    15 * 60 * 1000,
    "Thao tác xác thực quá nhiều lần. Vui lòng thử lại sau 15 phút.",
  );
  const otpLimiter = makeRateLimiter(
    env.rateLimitOtpMax,
    15 * 60 * 1000,
    "Gửi/thử OTP quá nhiều lần. Vui lòng thử lại sau.",
  );
  const proxyLimiter = makeRateLimiter(
    env.rateLimitProxyMax,
    5 * 60 * 1000,
    "Vượt giới hạn tải ảnh qua proxy. Vui lòng thử lại sau.",
  );

  app.use("/api/auth/login", authLimiter);
  app.use("/api/auth/register", authLimiter);
  app.use("/api/auth/forgot-password", otpLimiter);
  app.use("/api/auth/reset-password", otpLimiter);
  app.use("/api/auth/send-verify-email", otpLimiter);
  app.use("/api/auth/verify-email", otpLimiter);
  app.use("/api/track/request-otp", otpLimiter);
  app.use("/api/track/verify-otp", otpLimiter);

  app.get("/health", async (_req, res) => {
    try {
      await query("SELECT 1");
      const pong = await redis.ping();
      res.json({ ok: true, service: "teecraft-api", db: "up", redis: pong });
    } catch (err) {
      res.status(503).json({
        ok: false,
        service: "teecraft-api",
        error: env.isProd
          ? "Healthcheck failed"
          : err instanceof Error
            ? err.message
            : "Healthcheck failed",
      });
    }
  });

  app.use("/api", createP1Router(p1Service));
  app.use("/api", createP2Router(p2Service));
  app.use("/api", createP3Router(p3Service));
  app.use("/api", createP4Router(p4Service));

  // SSRF-safe external image proxy allowing WebGL canvas textures to load scraped product photos cleanly
  const isPrivateOrReservedIp = (ip: string): boolean => {
    const cleanIp = ip.trim().replace(/^\[|\]$/g, "").toLowerCase();
    const mappedMatch = cleanIp.match(/^(?:(?:0+:){1,5}|::)ffff:([0-9a-f.:]+)$/i);
    if (mappedMatch) {
      const rest = mappedMatch[1];
      if (net.isIPv4(rest)) return isPrivateOrReservedIp(rest);
      const hexParts = rest.split(":");
      if (hexParts.length === 2) {
        const hi = Number.parseInt(hexParts[0], 16);
        const lo = Number.parseInt(hexParts[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          return isPrivateOrReservedIp(ipv4);
        }
      }
      return true;
    }
    if (net.isIPv4(cleanIp)) {
      const parts = cleanIp.split(".").map(Number);
      if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
      if (parts[0] === 169 && parts[1] === 254) return true;
      if (parts[0] === 192 && parts[1] === 168) return true;
      if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
      if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
      return false;
    }
    return (
      cleanIp === "::1" ||
      cleanIp === "::" ||
      cleanIp === "0:0:0:0:0:0:0:0" ||
      cleanIp.startsWith("fc") ||
      cleanIp.startsWith("fd") ||
      cleanIp.startsWith("fe80")
    );
  };

  app.get("/api/image-proxy", proxyLimiter, async (req, res) => {
    const rawUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
    if (!rawUrl || rawUrl.length > 1500) {
      return res.status(400).json({ error: { code: "INVALID_URL", message: "Thiếu URL hình ảnh hợp lệ." } });
    }
    let targetUrl: URL;
    try {
      targetUrl = new URL(rawUrl);
    } catch {
      return res.status(400).json({ error: { code: "INVALID_URL", message: "URL không đúng định dạng." } });
    }
    if (targetUrl.protocol !== "http:" && targetUrl.protocol !== "https:") {
      return res.status(400).json({ error: { code: "INVALID_PROTOCOL", message: "Chỉ hỗ trợ HTTP/HTTPS." } });
    }

    const host = targetUrl.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (host === "localhost" || host.endsWith(".local")) {
      return res.status(403).json({ error: { code: "FORBIDDEN_HOST", message: "Không cho phép truy cập nội bộ." } });
    }

    try {
      if (net.isIP(host)) {
        if (isPrivateOrReservedIp(host)) {
          return res.status(403).json({ error: { code: "FORBIDDEN_IP", message: "Địa chỉ IP không hợp lệ." } });
        }
      } else {
        const resolved = await dns.lookup(host, { all: true });
        if (resolved.length === 0 || resolved.some((r) => isPrivateOrReservedIp(r.address))) {
          return res.status(403).json({ error: { code: "FORBIDDEN_HOST", message: "Tên miền trỏ vào mạng nội bộ." } });
        }
      }

      const upstream = await fetch(targetUrl.toString(), {
        redirect: "error",
        headers: {
          "User-Agent": "TeeCraftImageFetcher/1.0 (+https://teecraft.vn)",
          Accept: "image/*,*/*;q=0.8",
        },
        signal: AbortSignal.timeout(8000),
      });

      const contentType = upstream.headers.get("content-type") || "";
      if (!upstream.ok || !contentType.toLowerCase().startsWith("image/")) {
        return res.status(422).json({ error: { code: "INVALID_IMAGE", message: "Nguồn không trả về định dạng ảnh." } });
      }

      const lenHeader = Number(upstream.headers.get("content-length") || "0");
      if (lenHeader > 6 * 1024 * 1024) {
        return res.status(413).json({ error: { code: "IMAGE_TOO_LARGE", message: "Ảnh vượt quá 6MB." } });
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.byteLength > 6 * 1024 * 1024) {
        return res.status(413).json({ error: { code: "IMAGE_TOO_LARGE", message: "Ảnh vượt quá 6MB." } });
      }

      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.setHeader("Access-Control-Allow-Origin", "*");
      return res.status(200).send(buf);
    } catch {
      return res.status(502).json({ error: { code: "PROXY_FETCH_FAILED", message: "Không thể tải ảnh từ nguồn ngoài." } });
    }
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      return res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
          details: err.details,
        },
      });
    }
    if (err instanceof ZodError) {
      return res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Dữ liệu gửi lên không hợp lệ.",
          details: { issues: err.issues },
        },
      });
    }
    if (err instanceof multer.MulterError) {
      const isTooLarge = err.code === "LIMIT_FILE_SIZE";
      return res.status(isTooLarge ? 422 : 400).json({
        error: {
          code: err.code,
          message: isTooLarge ? "File tải lên vượt quá dung lượng cho phép (20MB)." : err.message,
        },
      });
    }
    console.error("[teecraft-api] Unhandled error:", err);
    return res.status(500).json({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: env.isProd
          ? "Lỗi hệ thống nội bộ."
          : err instanceof Error
            ? err.message
            : "Lỗi hệ thống nội bộ.",
      },
    });
  });

  return { app, p1Service, p2Service, p3Service, p4Service };
}
