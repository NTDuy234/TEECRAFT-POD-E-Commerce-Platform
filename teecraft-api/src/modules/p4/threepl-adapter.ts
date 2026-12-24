import { env } from "../../config/env.js";
import type { I3PLAdapter } from "../../shared/ports.js";
import { joinUrl } from "../p3/partner-adapter.js";

export class Mock3plAdapter implements I3PLAdapter {
  readonly carrierCode = "MOCK_3PL" as const;

  async createShipment(input: {
    orderId: string;
    orderCode: string;
    shippingAddressSnapshot: Record<string, unknown>;
    insuredValue: number;
    items: Array<{ sku: string; quantity: number }>;
  }): Promise<{ trackingNumber: string; trackingUrl: string }> {
    const endpoint = joinUrl(env.mockPartnerBaseUrl, "/api/3pl/shipments");
    const resp = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        order_id: input.orderId,
        order_code: input.orderCode,
        shipping_address: input.shippingAddressSnapshot,
        insured_value: input.insuredValue,
        items: input.items,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!resp.ok) {
      const txt = await resp.text().catch(() => "");
      throw new Error(`MOCK_3PL failed (${resp.status}): ${txt}`);
    }

    const data = (await resp.json()) as {
      tracking_number: string;
      tracking_url: string;
    };
    return {
      trackingNumber: data.tracking_number,
      trackingUrl: data.tracking_url,
    };
  }
}

export class Ghn3plAdapter implements I3PLAdapter {
  readonly carrierCode = "GHN" as const;

  constructor(private readonly fallback: Mock3plAdapter) {}

  async createShipment(input: {
    orderId: string;
    orderCode: string;
    shippingAddressSnapshot: Record<string, unknown>;
    insuredValue: number;
    items: Array<{ sku: string; quantity: number }>;
  }): Promise<{ trackingNumber: string; trackingUrl: string }> {
    if (!env.ghnToken || !env.ghnShopId) {
      return this.fallback.createShipment(input);
    }
    const base = env.ghnApiUrl.replace(/\/+$/, "");
    const snap = input.shippingAddressSnapshot || {};
    const resp = await fetch(`${base}/shipping-order/create`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Token: env.ghnToken,
        ShopId: env.ghnShopId,
      },
      body: JSON.stringify({
        payment_type_id: 1,
        required_note: "CHOXEMHANGKHONGTHU",
        to_name: String(snap.recipient || "Khách hàng TeeCraft"),
        to_phone: String(snap.phone || "0900000000"),
        to_address: String(snap.street || snap.address || "TP. Hồ Chí Minh"),
        to_ward_name: String(snap.ward || "Phường Bến Nghé"),
        to_district_name: String(snap.district || "Quận 1"),
        to_province_name: String(snap.province || "TP. Hồ Chí Minh"),
        weight: Math.max(250, input.items.reduce((s, i) => s + i.quantity * 250, 0)),
        service_type_id: 2,
        insurance_value: Math.round(input.insuredValue),
        client_order_code: input.orderCode,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => "");
      throw new Error(`GHN failed (${resp.status}): ${txt}`);
    }
    const json = (await resp.json()) as { data?: { order_code?: string } };
    const code = json.data?.order_code || `GHN-${input.orderCode}`;
    return {
      trackingNumber: code,
      trackingUrl: `https://donhang.ghn.vn/?order_code=${encodeURIComponent(code)}`,
    };
  }
}

export class Ghtk3plAdapter implements I3PLAdapter {
  readonly carrierCode = "GHTK" as const;

  constructor(private readonly fallback: Mock3plAdapter) {}

  async createShipment(input: {
    orderId: string;
    orderCode: string;
    shippingAddressSnapshot: Record<string, unknown>;
    insuredValue: number;
    items: Array<{ sku: string; quantity: number }>;
  }): Promise<{ trackingNumber: string; trackingUrl: string }> {
    if (!env.ghtkToken) {
      return this.fallback.createShipment(input);
    }
    const base = env.ghtkApiUrl.replace(/\/+$/, "");
    const snap = input.shippingAddressSnapshot || {};
    const resp = await fetch(`${base}/services/shipment/order`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Token: env.ghtkToken,
      },
      body: JSON.stringify({
        order: {
          id: input.orderCode,
          pick_name: "TeeCraft Fulfillment",
          pick_address: "Quận 10",
          pick_province: "TP. Hồ Chí Minh",
          pick_district: "Quận 10",
          pick_tel: "0900000001",
          name: String(snap.recipient || "Khách hàng TeeCraft"),
          address: String(snap.street || snap.address || "TP. Hồ Chí Minh"),
          province: String(snap.province || "TP. Hồ Chí Minh"),
          district: String(snap.district || "Quận 1"),
          ward: String(snap.ward || "Phường Bến Nghé"),
          tel: String(snap.phone || "0900000000"),
          value: Math.round(input.insuredValue),
        },
        products: input.items.map((it) => ({
          name: it.sku,
          weight: 0.25,
          quantity: it.quantity,
        })),
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => "");
      throw new Error(`GHTK failed (${resp.status}): ${txt}`);
    }
    const json = (await resp.json()) as { order?: { label?: string } };
    const code = json.order?.label || `GHTK-${input.orderCode}`;
    return {
      trackingNumber: code,
      trackingUrl: `https://i.ghtk.vn/${encodeURIComponent(code)}`,
    };
  }
}

export class ThreePlAdapterRegistry {
  private readonly mock3pl = new Mock3plAdapter();
  private readonly ghn = new Ghn3plAdapter(this.mock3pl);
  private readonly ghtk = new Ghtk3plAdapter(this.mock3pl);

  get(carrierCode: "MOCK_3PL" | "GHN" | "GHTK" = "MOCK_3PL"): I3PLAdapter {
    if (carrierCode === "GHN") return this.ghn;
    if (carrierCode === "GHTK") return this.ghtk;
    return this.mock3pl;
  }
}
