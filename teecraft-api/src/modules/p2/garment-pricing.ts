export type GarmentKey =
  | "crew-tee"
  | "oversize-tee"
  | "long-sleeve"
  | "heavy-boxy"
  | "hoodie"
  | "sweatshirt"
  | "zip-hoodie"
  | "bomber"
  | "coach";

export type FabricKey =
  | "compact-250"
  | "basic-180"
  | "heavy-320"
  | "fleece-400"
  | "twill-tech"
  | "wash-acid";

export type GenderFit = "Unisex" | "Nam" | "Nữ";
export type PrintSide = "Mặt trước" | "Mặt sau";

export const GARMENT_RETAIL_DELTAS: Record<GarmentKey, number> = {
  "crew-tee": 0,
  "oversize-tee": 10000,
  "long-sleeve": 35000,
  "heavy-boxy": 30000,
  hoodie: 130000,
  sweatshirt: 90000,
  "zip-hoodie": 150000,
  bomber: 180000,
  coach: 160000,
};

export const GARMENT_WHOLESALE_COSTS: Record<GarmentKey, number> = {
  "crew-tee": 140000,
  "oversize-tee": 150000,
  "long-sleeve": 165000,
  "heavy-boxy": 175000,
  hoodie: 235000,
  sweatshirt: 210000,
  "zip-hoodie": 250000,
  bomber: 285000,
  coach: 265000,
};

export const GARMENT_LABELS: Record<GarmentKey, string> = {
  "crew-tee": "Áo thun Cổ tròn",
  "oversize-tee": "Áo thun Form rộng",
  "long-sleeve": "Áo thun Tay dài",
  "heavy-boxy": "Heavyweight Boxy",
  hoodie: "Hoodie Nỉ bông",
  sweatshirt: "Sweatshirt Cổ tròn",
  "zip-hoodie": "Áo khoác Zip Nỉ",
  bomber: "Áo khoác Bomber",
  coach: "Áo khoác Coach",
};

export const FABRIC_RETAIL_DELTAS: Record<FabricKey, number> = {
  "compact-250": 0,
  "basic-180": 0,
  "heavy-320": 20000,
  "fleece-400": 30000,
  "twill-tech": 40000,
  "wash-acid": 25000,
};

export const FABRIC_LABELS: Record<FabricKey, string> = {
  "compact-250": "Cotton Compact 250gsm",
  "basic-180": "Áo thun Basic Thoáng Mát 190gsm",
  "heavy-320": "Heavyweight Boxy Dày 320gsm",
  "fleece-400": "Nỉ Chân Cua / Nỉ Bông 400gsm",
  "twill-tech": "Vải Dù Twill Kháng Nước",
  "wash-acid": "Wash Acid Vintage Cổ điển",
};

export const SIZE_PRICE_DELTAS: Record<string, number> = {
  S: 0,
  M: 0,
  L: 0,
  XL: 20000,
  "2XL": 35000,
  "3XL": 45000,
};

export const ALL_STANDARD_COLORS = [
  "Đen Classic",
  "Xanh Navy",
  "Trắng Tinh",
  "Xám Heather",
  "Xanh Rừng",
] as const;

export const ALL_STANDARD_SIZES = ["S", "M", "L", "XL", "2XL", "3XL"] as const;

export function normalizeGarmentKey(raw?: string | null): GarmentKey {
  if (raw && raw in GARMENT_RETAIL_DELTAS) return raw as GarmentKey;
  return "crew-tee";
}

export function normalizeFabricKey(raw?: string | null): FabricKey {
  if (raw && raw in FABRIC_RETAIL_DELTAS) return raw as FabricKey;
  return "compact-250";
}

export function normalizeGenderFit(raw?: string | null): GenderFit {
  if (raw === "Nam" || raw === "Nữ" || raw === "Unisex") return raw;
  return "Unisex";
}

export function normalizePrintSide(raw?: string | null): PrintSide {
  if (raw === "Mặt sau" || raw?.toUpperCase() === "BACK") return "Mặt sau";
  return "Mặt trước";
}

export function computeCustomizationDelta(garmentKey?: string | null, fabricKey?: string | null): number {
  const g = normalizeGarmentKey(garmentKey);
  const f = normalizeFabricKey(fabricKey);
  return GARMENT_RETAIL_DELTAS[g] + FABRIC_RETAIL_DELTAS[f];
}

export function buildCanonicalBlankStyle(params: {
  garmentKey?: string | null;
  fabricKey?: string | null;
  genderFit?: string | null;
}): string {
  const g = normalizeGarmentKey(params.garmentKey);
  const f = normalizeFabricKey(params.fabricKey);
  const fit = normalizeGenderFit(params.genderFit);
  return `${GARMENT_LABELS[g]} (${fit}) · ${FABRIC_LABELS[f]}`;
}

export function computeDynamicShippingFee(params: {
  province?: string | null;
  subtotal: number;
  shippingMethod: "STANDARD" | "EXPRESS";
}): { shippingFee: number; standardBaseFee: number; expressFee: number; zone: string } {
  const raw = (params.province || "").toLowerCase();
  let standardBaseFee = 40000;
  let zone = "PROVINCE";
  if (raw.includes("hồ chí minh") || raw.includes("ho chi minh") || raw === "tp.hcm" || raw === "hcm") {
    standardBaseFee = 30000;
    zone = "LOCAL_HCM";
  } else if (
    raw.includes("hà nội") ||
    raw.includes("ha noi") ||
    raw.includes("đà nẵng") ||
    raw.includes("da nang") ||
    raw.includes("bình dương") ||
    raw.includes("đồng nai") ||
    raw.includes("cần thơ")
  ) {
    standardBaseFee = 35000;
    zone = "METRO";
  }
  const expressFee = standardBaseFee + 15000;
  if (params.subtotal <= 0) {
    return { shippingFee: 0, standardBaseFee, expressFee, zone };
  }
  const shippingFee =
    params.shippingMethod === "EXPRESS"
      ? expressFee
      : params.subtotal >= 499000
        ? 0
        : standardBaseFee;
  return { shippingFee, standardBaseFee, expressFee, zone };
}
