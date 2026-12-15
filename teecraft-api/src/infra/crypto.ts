import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

export type JwtUserPayload = {
  userId: string;
  email: string;
  fullName: string;
  role: "CUSTOMER" | "DESIGNER" | "REVIEWER" | "OPS" | "ADMIN";
};

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(plain: string, stored: string): boolean {
  if (stored.startsWith("scrypt:")) {
    const [, salt, hash] = stored.split(":");
    const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
    return safeCompareHex(derived, hash);
  }
  // Demo placeholder password is only allowed outside production environments
  if (!env.isProd && stored.startsWith("$2b$10$teecraftdemoplaceholderhash")) {
    return plain === "teecraft123";
  }
  return false;
}

export function signJwt(payload: JwtUserPayload): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: "12h" });
}

export function verifyJwt(token: string): JwtUserPayload {
  return jwt.verify(token, env.jwtSecret) as JwtUserPayload;
}

export function sha256Hex(input: Buffer | string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export function hmacSha256Hex(secret: string, data: Buffer | string): string {
  return crypto.createHmac("sha256", secret).update(data).digest("hex");
}

export function safeCompareHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/** Generate cryptographically secure 6-digit OTP (NFR-05). */
export function generateOtp6(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

export function maskPhone(phone?: string | null): string {
  if (!phone) return "***";
  const digits = phone.replace(/\s+/g, "");
  if (digits.length <= 4) return "***";
  return `${digits.slice(0, 3)}****${digits.slice(-3)}`;
}
