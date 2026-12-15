import type { NextFunction, Request, Response } from "express";
import { verifyJwt, type JwtUserPayload } from "../infra/crypto.js";
import { query } from "../infra/db.js";
import { ForbiddenError, UnauthorizedError } from "./errors.js";

export type AuthenticatedRequest = Request & {
  user?: JwtUserPayload;
};

export async function authenticate(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return next(new UnauthorizedError("MISSING_TOKEN", "Vui lòng đăng nhập để tiếp tục."));
  }
  const token = header.slice(7).trim();
  let decoded: JwtUserPayload;
  try {
    decoded = verifyJwt(token);
  } catch {
    return next(new UnauthorizedError("INVALID_TOKEN", "Phiên đăng nhập hết hạn hoặc không hợp lệ."));
  }

  try {
    const userRes = await query<{ status: string }>(
      `SELECT status FROM users WHERE user_id = $1`,
      [decoded.userId],
    );
    const dbUser = userRes.rows[0];
    if (!dbUser) {
      return next(new UnauthorizedError("INVALID_TOKEN", "Tài khoản không còn tồn tại."));
    }
    if (dbUser.status !== "ACTIVE") {
      return next(new ForbiddenError("ACCOUNT_LOCKED", "Tài khoản hiện đang bị khóa hoặc tạm ngừng."));
    }
    req.user = decoded;
    return next();
  } catch (err) {
    return next(err);
  }
}

export async function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
) {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    try {
      const decoded = verifyJwt(header.slice(7).trim());
      const userRes = await query<{ status: string }>(
        `SELECT status FROM users WHERE user_id = $1`,
        [decoded.userId],
      );
      if (userRes.rows[0]?.status === "ACTIVE") {
        req.user = decoded;
      }
    } catch {
      // ignore invalid optional token
    }
  }
  next();
}

export function requireRoles(...allowedRoles: JwtUserPayload["role"][]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new UnauthorizedError("UNAUTHENTICATED", "Vui lòng đăng nhập."));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new ForbiddenError(
          "INSUFFICIENT_ROLE",
          `Chức năng chỉ dành cho vai trò: ${allowedRoles.join(", ")}.`,
        ),
      );
    }
    return next();
  };
}
