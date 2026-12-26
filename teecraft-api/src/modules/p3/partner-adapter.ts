import { env } from "../../config/env.js";
import type { IPartnerAdapter } from "../../shared/ports.js";

export function joinUrl(baseUrl: string, path: string): string {
  const effectiveBase =
    env.embeddedMockPartner && /^https?:\/\/(localhost|127\.0\.0\.1):(4010|4011)\/?$/i.test(baseUrl.trim())
      ? `http://127.0.0.1:${env.apiPort}/mock-partner-sandbox`
      : baseUrl;
  const cleanBase = effectiveBase.replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${cleanBase}${cleanPath}`;
}

async function safeParseJson(resp: Response): Promise<unknown> {
  const text = await resp.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { rawText: text };
  }
}

export class TeeCraftCustomAdapter implements IPartnerAdapter {
  readonly code = "TEECRAFT_CUSTOM";

  // [Sequence S3 - Bước 8] Chuyển đơn in sang Xưởng in đối tác (Partner API) kèm header Idempotency-Key chống trùng lặp
  async sendOrder(
    partner: {
      partnerId: string;
      apiBaseUrl: string;
      createOrderPath: string;
      outboundCredential: string;
    },
    payload: Record<string, unknown>,
    idempotencyKey: string,
    timeoutMs: number,
  ): Promise<{ ok: boolean; httpStatus: number; partnerOrderId?: string; raw: unknown; error?: string }> {
    const url = joinUrl(partner.apiBaseUrl, partner.createOrderPath);
    try {
      const resp = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
          Authorization: `Bearer ${partner.outboundCredential}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const raw = (await safeParseJson(resp)) as Record<string, unknown>;
      // [Sequence S3 - Bước 9 & 10] Nhận mã đơn sản xuất (partner_order_id) từ Xưởng in và trả kết quả tiếp nhận về p3.service.ts
      const partnerOrderId =
        typeof raw?.partner_order_id === "string"
          ? raw.partner_order_id
          : typeof raw?.partnerOrderId === "string"
            ? raw.partnerOrderId
            : undefined;
      if (!resp.ok) {
        return {
          ok: false,
          httpStatus: resp.status,
          partnerOrderId,
          raw,
          error: typeof raw?.error === "string" ? raw.error : `HTTP ${resp.status}`,
        };
      }
      return {
        ok: true,
        httpStatus: resp.status,
        partnerOrderId,
        raw,
      };
    } catch (err) {
      const isTimeout =
        err instanceof Error &&
        (err.name === "TimeoutError" || err.name === "AbortError" || /timeout/i.test(err.message));
      return {
        ok: false,
        httpStatus: isTimeout ? 408 : 503,
        raw: { error: err instanceof Error ? err.message : "Network error", isTimeout },
        error: isTimeout ? "PARTNER_TIMEOUT" : err instanceof Error ? err.message : "NETWORK_ERROR",
      };
    }
  }

  async lookupOrder(
    partner: {
      apiBaseUrl: string;
      statusLookupPath: string | null;
      outboundCredential: string;
    },
    lookupId: string,
    timeoutMs: number,
  ): Promise<{ found: boolean; status?: string; partnerOrderId?: string; raw?: unknown }> {
    const template = partner.statusLookupPath || "/api/orders/:id";
    const encodedId = encodeURIComponent(lookupId);
    const resolvedPath = template.includes("{id}")
      ? template.replace("{id}", encodedId)
      : template.includes(":id")
        ? template.replace(":id", encodedId)
        : `${template.replace(/\/+$/, "")}/${encodedId}`;
    const url = joinUrl(partner.apiBaseUrl, resolvedPath);

    try {
      const resp = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${partner.outboundCredential}`,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      const raw = (await safeParseJson(resp)) as Record<string, unknown>;
      if (!resp.ok || raw?.found === false) {
        return { found: false, raw };
      }
      return {
        found: true,
        status: typeof raw?.status === "string" ? raw.status : undefined,
        partnerOrderId:
          typeof raw?.partner_order_id === "string"
            ? raw.partner_order_id
            : typeof raw?.partnerOrderId === "string"
              ? raw.partnerOrderId
              : undefined,
        raw,
      };
    } catch (err) {
      return {
        found: false,
        raw: { error: err instanceof Error ? err.message : "Lookup network error" },
      };
    }
  }

  async revokeOrder(
    partner: {
      apiBaseUrl: string;
      revokePath: string;
      outboundCredential: string;
    },
    partnerOrderId: string,
    payload: Record<string, unknown>,
    timeoutMs: number,
  ): Promise<{ ok: boolean; httpStatus: number; raw: unknown }> {
    const template = partner.revokePath || "/api/orders/:id/revoke";
    const encodedId = encodeURIComponent(partnerOrderId);
    const resolvedPath = template.includes("{id}")
      ? template.replace("{id}", encodedId)
      : template.includes(":id")
        ? template.replace(":id", encodedId)
        : `${template.replace(/\/+$/, "")}/${encodedId}`;
    const url = joinUrl(partner.apiBaseUrl, resolvedPath);

    try {
      const resp = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${partner.outboundCredential}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const raw = await safeParseJson(resp);
      return { ok: resp.ok, httpStatus: resp.status, raw };
    } catch (err) {
      return {
        ok: false,
        httpStatus: 503,
        raw: { error: err instanceof Error ? err.message : "Revoke request failed" },
      };
    }
  }
}

export class PartnerAdapterRegistry {
  private readonly adapters: Map<string, IPartnerAdapter>;

  constructor() {
    const custom = new TeeCraftCustomAdapter();
    this.adapters = new Map([[custom.code, custom]]);
  }

  get(adapterType?: string | null): IPartnerAdapter {
    return this.adapters.get(adapterType || "TEECRAFT_CUSTOM") || this.adapters.get("TEECRAFT_CUSTOM")!;
  }
}
