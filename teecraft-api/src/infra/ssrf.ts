import dns from "node:dns/promises";
import net from "node:net";
import { AppError, ForbiddenError } from "../shared/errors.js";

/** Return true when IPv4/IPv6/mapped-IPv6 belongs to loopback, private, link-local, CGNAT, or ULA ranges. */
export function isPrivateOrReservedIp(ip: string): boolean {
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
}

/** Parse and strictly validate an external HTTP/HTTPS URL against internal SSRF targets. */
export async function validateSafeExternalUrl(rawUrl: string): Promise<URL> {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1500) {
    throw new AppError(400, "INVALID_URL", "Thiếu URL hợp lệ.");
  }

  let targetUrl: URL;
  try {
    targetUrl = new URL(trimmed);
  } catch {
    throw new AppError(400, "INVALID_URL", "URL không đúng định dạng.");
  }

  if (targetUrl.protocol !== "http:" && targetUrl.protocol !== "https:") {
    throw new AppError(400, "INVALID_PROTOCOL", "Chỉ hỗ trợ HTTP/HTTPS.");
  }

  const host = targetUrl.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    throw new ForbiddenError("FORBIDDEN_HOST", "Không cho phép truy cập nội bộ.");
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new ForbiddenError("FORBIDDEN_IP", "Địa chỉ IP không hợp lệ.");
    }
  } else {
    const resolved = await dns.lookup(host, { all: true }).catch(() => []);
    if (resolved.length === 0 || resolved.some((r) => isPrivateOrReservedIp(r.address))) {
      throw new ForbiddenError("FORBIDDEN_HOST", "Tên miền trỏ vào mạng nội bộ.");
    }
  }

  return targetUrl;
}

/** Perform an SSRF-safe outbound HTTP request with manual redirect validation. */
export async function safeExternalFetch(
  rawUrl: string,
  options: {
    headers?: Record<string, string>;
    timeoutMs?: number;
    maxRedirects?: number;
  } = {},
): Promise<{ response: globalThis.Response; finalUrl: string }> {
  const maxRedirects = options.maxRedirects ?? 3;
  let currentUrl = (await validateSafeExternalUrl(rawUrl)).toString();

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const response = await fetch(currentUrl, {
      redirect: "manual",
      headers: options.headers,
      signal: AbortSignal.timeout(options.timeoutMs ?? 10000),
    });

    const isRedirect = response.status >= 300 && response.status < 400;
    const location = response.headers.get("location");
    if (!isRedirect || !location) {
      return { response, finalUrl: currentUrl };
    }

    if (hop === maxRedirects) {
      throw new AppError(502, "TOO_MANY_REDIRECTS", "URL chuyển hướng quá nhiều lần.");
    }

    const nextUrl = new URL(location, currentUrl).toString();
    currentUrl = (await validateSafeExternalUrl(nextUrl)).toString();
  }

  throw new AppError(502, "EXTERNAL_FETCH_FAILED", "Không thể truy cập URL bên ngoài.");
}
