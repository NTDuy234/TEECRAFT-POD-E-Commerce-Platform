import { COLOR_SWATCHES, photos, products as baseProducts, type Product } from "../data/products.mock";
import { resolveApiUrl, type ApiShopProduct } from "./api.client";

export const resolveApiMediaUrl = resolveApiUrl;

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

const ARTWORK_PALETTES = [
  ["#0F172A", "#14B8A6", "#F8FAFC"],
  ["#1E1B4B", "#F97316", "#FEF3C7"],
  ["#14532D", "#4ADE80", "#ECFDF5"],
  ["#3B0764", "#EC4899", "#FDF2F8"],
  ["#27272A", "#EAB308", "#FEF9C3"],
  ["#1E293B", "#38BDF8", "#F0F9FF"],
] as const;

export function buildCatalogArtworkSvg(
  title: string,
  category: string,
  designer: string,
  seedNum: number,
): string {
  const [bg, accent, ink] = ARTWORK_PALETTES[Math.abs(seedNum) % ARTWORK_PALETTES.length];
  const shortTitle = title.length > 26 ? `${title.slice(0, 24)}…` : title;
  const codeBadge = `#${String((seedNum % 999) + 1).padStart(3, "0")}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="900" viewBox="0 0 800 900">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg}"/>
        <stop offset="100%" stop-color="#090D16"/>
      </linearGradient>
    </defs>
    <rect width="800" height="900" fill="url(#g)"/>
    <circle cx="400" cy="360" r="220" fill="${accent}" fill-opacity="0.16" stroke="${accent}" stroke-width="4"/>
    <rect x="190" y="210" width="420" height="300" rx="28" fill="none" stroke="${ink}" stroke-opacity="0.3" stroke-width="3"/>
    <text x="400" y="285" text-anchor="middle" fill="${accent}" font-family="system-ui,sans-serif" font-size="24" font-weight="800" letter-spacing="4">${escapeXml(category.toUpperCase())}</text>
    <text x="400" y="375" text-anchor="middle" fill="${ink}" font-family="system-ui,sans-serif" font-size="36" font-weight="900">${escapeXml(shortTitle)}</text>
    <text x="400" y="435" text-anchor="middle" fill="${ink}" fill-opacity="0.72" font-family="system-ui,sans-serif" font-size="22" font-weight="600">TEECRAFT STUDIO - ${escapeXml(codeBadge)}</text>
    <line x1="250" y1="590" x2="550" y2="590" stroke="${accent}" stroke-width="5" stroke-linecap="round"/>
    <text x="400" y="650" text-anchor="middle" fill="${ink}" fill-opacity="0.85" font-family="system-ui,sans-serif" font-size="24" font-weight="700">BY ${escapeXml(designer.toUpperCase())}</text>
    <text x="400" y="700" text-anchor="middle" fill="${accent}" font-family="system-ui,sans-serif" font-size="18" font-weight="700">POD COTTON 250GSM - DTG 300 DPI</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function hashUuidToNumericId(uuid: string): number {
  let hash = 0;
  for (let i = 0; i < uuid.length; i++) {
    hash = (hash * 31 + uuid.charCodeAt(i)) | 0;
  }
  return 1000 + Math.abs(hash % 899999);
}

// (reused resolveApiMediaUrl from api.client.ts)

export function mapApiProductToUiProduct(api: ApiShopProduct, index = 0): Product {
  const localMatch = baseProducts.find(
    (p) => p.name.trim().toLowerCase() === api.title.trim().toLowerCase(),
  );
  const stableId = localMatch ? localMatch.id : hashUuidToNumericId(api.product_id);
  const numericSeed = stableId + index;
  const hasRealMockupUrl = /^https?:\/\//i.test(api.mockup_image_key || "");
  const realPublicUrl = resolveApiMediaUrl(api.public_image_url);
  const image = hasRealMockupUrl
    ? api.mockup_image_key
    : realPublicUrl
      ? realPublicUrl
    : localMatch
      ? localMatch.image
      : api.source_type === "SEED_IMPORT"
        ? buildCatalogArtworkSvg(api.title, api.category_name, api.designer_name, numericSeed)
        : photos[Math.abs(numericSeed) % photos.length];

  const soldCount = Number(api.sold_count ?? localMatch?.sold ?? 0);
  const reviewCount = Number(api.review_count ?? 0);
  const ratingAvg = reviewCount > 0 ? Number(api.rating_avg || 5).toFixed(1) : localMatch?.rating || "4.9";

  const matchedSwatches =
    api.mockup_colors && api.mockup_colors.length > 0
      ? COLOR_SWATCHES.filter((sw) => api.mockup_colors!.includes(sw.name)).map((sw) => sw.hex)
      : [];
  const primarySwatchHex =
    COLOR_SWATCHES.find((sw) => sw.name === api.primary_color)?.hex || COLOR_SWATCHES[0].hex;

  const blankColorsRaw = Array.isArray(api.available_colors_json)
    ? api.available_colors_json
        .map((c) => (typeof c === "string" ? c : c && typeof c === "object" && "name" in c ? String((c as { name: string }).name) : ""))
        .filter(Boolean)
    : [];
  const blankSwatches =
    blankColorsRaw.length > 0
      ? COLOR_SWATCHES.filter(
          (sw) =>
            blankColorsRaw.includes(sw.name) ||
            blankColorsRaw.some((v) => v.toLowerCase() === sw.hex.toLowerCase()),
        ).map((sw) => sw.hex)
      : [];

  return {
    id: stableId,
    apiProductId: api.product_id,
    apiDesignId: api.design_id,
    name: api.title,
    category: api.category_name,
    price: Math.round(Number(api.base_price)),
    designer: api.designer_name,
    image,
    rating: ratingAvg,
    sold: soldCount,
    reviewCount,
    soldCount,
    garmentKey: api.garment_key,
    description: api.description,
    license: api.license,
    swatches:
      api.source_type === "DESIGNER_UPLOAD" && blankSwatches.length > matchedSwatches.length
        ? blankSwatches
        : matchedSwatches.length > 0
          ? matchedSwatches
          : localMatch?.swatches || [primarySwatchHex],
    tag:
      soldCount >= 5
        ? "Bán chạy"
        : realPublicUrl && api.source_type === "SEED_IMPORT"
          ? "Nhập mới"
          : localMatch?.tag || (api.source_type === "DESIGNER_UPLOAD" ? "Mới" : ""),
  };
}
