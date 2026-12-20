import { env } from "../../config/env.js";
import { sha256Hex } from "../../infra/crypto.js";
import { uploadPrivateObject, uploadPublicObject } from "../../infra/minio.js";
import { safeExternalFetch } from "../../infra/ssrf.js";
import { AppError } from "../../shared/errors.js";

export type ScrapedCatalogCandidate = {
  title: string;
  description: string;
  categorySlug: string;
  basePrice: number;
  sourceUrl: string;
  imageUrl: string;
  galleryImageUrls: string[];
  license: string;
  brand?: string;
};

export type ScrapePreviewResult = {
  strategy: "shopify_json" | "json_ld" | "html_cards" | "opengraph" | "raw_json" | "raw_csv";
  sourceOrigin: string;
  scrapedAt: string;
  items: ScrapedCatalogCandidate[];
  warnings: string[];
};

const BROWSER_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
  "Accept-Language": "vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7",
};

const IMAGE_HEADERS: Record<string, string> = {
  "User-Agent": BROWSER_HEADERS["User-Agent"],
  Accept: "image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8",
};

const IGNORED_IMAGE_PATTERNS =
  /(sprite|favicon|icon[-_]|logo[-_\.]|badge|payment|visa|mastercard|placeholder|blank\.gif|1x1|pixel\.gif|\.svg(\?|$))/i;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function toAbsoluteHttpUrl(raw: string | undefined, baseUrl: string): string {
  if (!raw) return "";
  const cleaned = raw.trim().replace(/^['"]|['"]$/g, "");
  if (!cleaned || cleaned.startsWith("data:") || cleaned.startsWith("javascript:")) return "";
  try {
    const resolved = cleaned.startsWith("//")
      ? new URL(`https:${cleaned}`)
      : new URL(cleaned, baseUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return "";
    return resolved.toString();
  } catch {
    return "";
  }
}

function pickLargestFromSrcset(srcset: string, baseUrl: string): string {
  const parts = srcset
    .split(",")
    .map((entry) => entry.trim().split(/\s+/)[0])
    .filter(Boolean);
  const last = parts[parts.length - 1] || "";
  return toAbsoluteHttpUrl(last, baseUrl);
}

/** Normalize prices from USD/EUR/VND text or numbers into rounded VND retail prices. */
export function normalizePriceToVnd(rawValue: unknown, currencyHint = ""): number {
  if (typeof rawValue === "number" && Number.isFinite(rawValue) && rawValue > 0) {
    const curr = currencyHint.toUpperCase();
    let vnd = rawValue;
    if (curr === "USD" || (rawValue < 500 && !curr.includes("VND") && !curr.includes("Đ"))) {
      vnd = rawValue * 25500;
    } else if (curr === "EUR") {
      vnd = rawValue * 27500;
    } else if (curr === "GBP") {
      vnd = rawValue * 32000;
    }
    const rounded = Math.round(vnd / 1000) * 1000;
    return Math.min(1490000, Math.max(189000, rounded));
  }

  const text = String(rawValue || "").trim();
  if (!text) return 319000;

  const isDollar = /\$|\busd\b/i.test(text) || currencyHint.toUpperCase() === "USD";
  const isEuro = /€|\beur\b/i.test(text) || currencyHint.toUpperCase() === "EUR";
  const isPlainDecimal = /^\d+(?:\.\d{1,2})$/.test(text);
  if (isDollar || isEuro || isPlainDecimal) {
    const numMatch = text.replace(/,/g, ".").match(/(\d+(?:\.\d+)?)/);
    if (numMatch) {
      return normalizePriceToVnd(Number(numMatch[1]), isEuro ? "EUR" : "USD");
    }
  }

  const digits = text.replace(/[^\d]/g, "");
  if (!digits) return 319000;
  const parsed = Number(digits);
  if (!Number.isFinite(parsed) || parsed <= 0) return 319000;
  return normalizePriceToVnd(parsed, parsed < 1000 ? "USD" : "VND");
}

/** Infer one of TeeCraft's 6 seeded Postgres categories from product text. */
export function inferCategorySlug(text: string, fallbackSlug = "bo-suu-tap-do-thi"): string {
  const lower = text.toLowerCase();
  if (/(việt|viet|sài gòn|saigon|hà nội|hanoi|rồng|hổ|trống đồng|đông dương|phượng)/i.test(lower)) {
    return "nghe-thuat-viet";
  }
  if (/(tối giản|minimal|mono|abstract|shape|khối hình|typo|line art)/i.test(lower)) {
    return "do-hoa-toi-gian";
  }
  if (/(hoài cổ|retro|vintage|classic|199\d|80s|90s|old school|y2k)/i.test(lower)) {
    return "cam-hung-hoai-co";
  }
  if (/(thiên nhiên|nature|wave|ocean|biển|sóng|mountain|núi|forest|tree|botanical|floral)/i.test(lower)) {
    return "thien-nhien";
  }
  if (/(gen z|meme|mèo|cat|coffee|cà phê|gaming|anime|chill|fun)/i.test(lower)) {
    return "van-hoa-gen-z";
  }
  if (/(đô thị|urban|street|city|cyber|neon|night|phố)/i.test(lower)) {
    return "bo-suu-tap-do-thi";
  }
  return fallbackSlug;
}

function isUsableProductImage(url: string): boolean {
  if (!url) return false;
  return !IGNORED_IMAGE_PATTERNS.test(url);
}

function extractMetaMap(html: string): Record<string, string> {
  const map: Record<string, string> = {};
  const metaRegex = /<meta\s+([^>]+)>/gi;
  let m: RegExpExecArray | null;
  while ((m = metaRegex.exec(html)) !== null) {
    const attrs = m[1];
    const keyMatch = attrs.match(/(?:property|name)=["']([^"']+)["']/i);
    const valMatch = attrs.match(/content=["']([^"']*)["']/i);
    if (keyMatch && valMatch) {
      map[keyMatch[1].toLowerCase()] = decodeHtmlEntities(valMatch[1]);
    }
  }
  return map;
}

function extractJsonLdProducts(
  html: string,
  baseUrl: string,
  originHost: string,
  defaultCategorySlug?: string,
): ScrapedCatalogCandidate[] {
  const results: ScrapedCatalogCandidate[] = [];
  const scriptRegex =
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;

  const visitNode = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(visitNode);
      return;
    }
    const obj = node as Record<string, unknown>;
    if (Array.isArray(obj["@graph"])) {
      obj["@graph"].forEach(visitNode);
    }
    if (Array.isArray(obj.itemListElement)) {
      obj.itemListElement.forEach(visitNode);
    }
    if (obj.item && typeof obj.item === "object") {
      visitNode(obj.item);
    }

    const rawType = obj["@type"];
    const typeList = Array.isArray(rawType) ? rawType : [rawType];
    if (typeList.some((t) => typeof t === "string" && /product/i.test(t))) {
      const title = decodeHtmlEntities(String(obj.name || ""));
      if (title.length < 3) return;

      const rawImages: string[] = [];
      const pushImg = (v: unknown) => {
        if (typeof v === "string") {
          const abs = toAbsoluteHttpUrl(v, baseUrl);
          if (isUsableProductImage(abs)) rawImages.push(abs);
        } else if (Array.isArray(v)) {
          v.forEach(pushImg);
        } else if (v && typeof v === "object") {
          pushImg((v as Record<string, unknown>).url || (v as Record<string, unknown>).contentUrl);
        }
      };
      pushImg(obj.image);
      if (rawImages.length === 0) return;

      let price = 319000;
      const offers = Array.isArray(obj.offers) ? obj.offers[0] : obj.offers;
      if (offers && typeof offers === "object") {
        const offerObj = offers as Record<string, unknown>;
        price = normalizePriceToVnd(
          offerObj.price ?? offerObj.lowPrice ?? offerObj.highPrice,
          String(offerObj.priceCurrency || ""),
        );
      }

      const description =
        decodeHtmlEntities(String(obj.description || "")) ||
        `Mẫu áo POD nhập từ ${originHost}: ${title}`;
      const productUrl = toAbsoluteHttpUrl(String(obj.url || ""), baseUrl) || baseUrl;

      results.push({
        title: title.slice(0, 180),
        description: description.slice(0, 600),
        categorySlug: inferCategorySlug(`${title} ${description}`, defaultCategorySlug),
        basePrice: price,
        sourceUrl: productUrl,
        imageUrl: rawImages[0],
        galleryImageUrls: Array.from(new Set(rawImages)).slice(1, 4),
        license: `Imported Reference (${originHost})`,
      });
    }
  };

  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      visitNode(parsed);
    } catch {
      // skip malformed JSON-LD blocks
    }
  }
  return results;
}

function extractHtmlProductCards(
  html: string,
  baseUrl: string,
  originHost: string,
  defaultCategorySlug?: string,
): ScrapedCatalogCandidate[] {
  const results: ScrapedCatalogCandidate[] = [];
  const blockRegex =
    /<(article|li|div)\b[^>]*(?:product|item|card|grid-item|design|artwork)[^>]*>([\s\S]{40,3500}?)<\/\1>/gi;
  let blockMatch: RegExpExecArray | null;

  while ((blockMatch = blockRegex.exec(html)) !== null && results.length < 40) {
    const snippet = blockMatch[2];
    const imgMatch = snippet.match(/<img\b[^>]*>/i);
    if (!imgMatch) continue;
    const imgTag = imgMatch[0];

    const srcMatch = imgTag.match(/(?:data-src|data-lazy-src|src)=["']([^"']+)["']/i);
    const srcsetMatch = imgTag.match(/(?:data-srcset|srcset)=["']([^"']+)["']/i);
    const imageUrl =
      toAbsoluteHttpUrl(srcMatch?.[1], baseUrl) ||
      (srcsetMatch ? pickLargestFromSrcset(srcsetMatch[1], baseUrl) : "");
    if (!isUsableProductImage(imageUrl)) continue;

    const altMatch = imgTag.match(/alt=["']([^"']+)["']/i);
    const titleTagMatch = snippet.match(
      /<(?:h1|h2|h3|h4|a|span|p)\b[^>]*class=["'][^"']*(?:title|name|heading|product-name)[^"']*["'][^>]*>([\s\S]*?)<\/(?:h1|h2|h3|h4|a|span|p)>/i,
    );
    const headingMatch = snippet.match(/<(?:h2|h3|h4)\b[^>]*>([\s\S]*?)<\/(?:h2|h3|h4)>/i);
    const rawTitle =
      decodeHtmlEntities(titleTagMatch?.[1] || headingMatch?.[1] || altMatch?.[1] || "");
    if (rawTitle.length < 3 || /^(menu|logo|icon|banner)$/i.test(rawTitle)) continue;

    const hrefMatch = snippet.match(/<a\b[^>]*href=["']([^"'#]+)["']/i);
    const sourceUrl = toAbsoluteHttpUrl(hrefMatch?.[1], baseUrl) || baseUrl;

    const priceMatch = snippet.match(
      /(?:[$€£]\s*\d+(?:[.,]\d{2})?|\d{1,3}(?:[.,]\d{3})+\s*(?:đ|vnđ|vnd)|[\d.,]+\s*(?:usd|vnd))/i,
    );
    const basePrice = normalizePriceToVnd(priceMatch?.[0] || "");

    results.push({
      title: rawTitle.slice(0, 180),
      description: `Mẫu sản phẩm tham chiếu cào từ ${originHost} · ${rawTitle}`,
      categorySlug: inferCategorySlug(rawTitle, defaultCategorySlug),
      basePrice,
      sourceUrl,
      imageUrl,
      galleryImageUrls: [],
      license: `Imported Reference (${originHost})`,
    });
  }

  return results;
}

function dedupeCandidates(
  candidates: ScrapedCatalogCandidate[],
  limit: number,
): ScrapedCatalogCandidate[] {
  const seen = new Set<string>();
  const clean: ScrapedCatalogCandidate[] = [];
  for (const item of candidates) {
    if (!item.title || !item.imageUrl || !item.sourceUrl) continue;
    const key = `${item.title.toLowerCase().trim()}::${item.imageUrl}`;
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(item);
    if (clean.length >= limit) break;
  }
  return clean;
}

/** Parse CSV rows pasted by admin: title,price,categorySlug,imageUrl,sourceUrl,license */
function parseCsvRows(raw: string, defaultCategorySlug?: string): ScrapedCatalogCandidate[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const splitLine = (line: string) => {
    const cols: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        cols.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    cols.push(cur.trim());
    return cols;
  };

  const firstLower = lines[0].toLowerCase();
  const startIdx = firstLower.includes("title") && firstLower.includes("image") ? 1 : 0;
  const items: ScrapedCatalogCandidate[] = [];
  for (let i = startIdx; i < lines.length && items.length < 30; i++) {
    const cols = splitLine(lines[i]);
    if (cols.length < 4) continue;
    const [title, rawPrice, catOrUrl, maybeImg, maybeSrc, maybeLicense] = cols;
    const imageUrl = toAbsoluteHttpUrl(maybeImg || catOrUrl, "https://teecraft.vn");
    if (!title || !imageUrl) continue;
    items.push({
      title: title.slice(0, 180),
      description: `Mẫu sản phẩm nhập CSV · ${title}`,
      categorySlug: catOrUrl.includes("http")
        ? inferCategorySlug(title, defaultCategorySlug)
        : catOrUrl || inferCategorySlug(title, defaultCategorySlug),
      basePrice: normalizePriceToVnd(rawPrice),
      sourceUrl: toAbsoluteHttpUrl(maybeSrc, "https://teecraft.vn") || imageUrl,
      imageUrl,
      galleryImageUrls: [],
      license: maybeLicense || "Admin CSV Catalog Import",
    });
  }
  return items;
}

/** Pure multi-strategy extractor for Shopify JSON, JSON-LD, HTML product cards, OpenGraph, and CSV. */
export function parseExternalCatalogDocument(params: {
  url: string;
  contentType: string;
  body: string;
  limit?: number;
  defaultCategorySlug?: string;
}): ScrapePreviewResult {
  const limit = Math.min(30, Math.max(1, params.limit || 12));
  const warnings: string[] = [];
  let originHost = "external-site";
  try {
    originHost = new URL(params.url).hostname;
  } catch {
    // keep default
  }

  const trimmed = params.body.trim();

  // 1. JSON payload (Shopify products.json / generic JSON array)
  if (
    params.contentType.includes("json") ||
    trimmed.startsWith("{") ||
    trimmed.startsWith("[")
  ) {
    try {
      const json = JSON.parse(trimmed) as Record<string, unknown> | unknown[];
      const shopifyList = Array.isArray(json)
        ? json
        : Array.isArray((json as Record<string, unknown>).products)
          ? ((json as Record<string, unknown>).products as unknown[])
          : (json as Record<string, unknown>).product
            ? [(json as Record<string, unknown>).product]
            : null;

      if (shopifyList) {
        const items: ScrapedCatalogCandidate[] = [];
        for (const rawEntry of shopifyList) {
          if (!rawEntry || typeof rawEntry !== "object") continue;
          const p = rawEntry as Record<string, unknown>;
          const title = decodeHtmlEntities(String(p.title || p.name || ""));
          const imagesRaw = Array.isArray(p.images) ? p.images : p.image ? [p.image] : [];
          const urls = imagesRaw
            .map((img) =>
              typeof img === "string"
                ? toAbsoluteHttpUrl(img, params.url)
                : toAbsoluteHttpUrl(String((img as Record<string, unknown>)?.src || ""), params.url),
            )
            .filter(isUsableProductImage);
          const imageUrl = urls[0] || toAbsoluteHttpUrl(String(p.imageUrl || ""), params.url);
          if (!title || !imageUrl) continue;

          const variants = Array.isArray(p.variants) ? p.variants : [];
          const firstVar = variants[0] as Record<string, unknown> | undefined;
          const basePrice = normalizePriceToVnd(p.price ?? firstVar?.price ?? "");
          const handle = String(p.handle || "").trim();
          const sourceUrl =
            toAbsoluteHttpUrl(String(p.sourceUrl || p.url || ""), params.url) ||
            (handle ? new URL(`/products/${handle}`, params.url).toString() : params.url);
          const desc =
            decodeHtmlEntities(String(p.body_html || p.description || "")) ||
            `Mẫu áo nhập từ ${originHost} · ${title}`;

          items.push({
            title: title.slice(0, 180),
            description: desc.slice(0, 600),
            categorySlug: inferCategorySlug(
              `${title} ${String(p.product_type || "")} ${String(p.tags || "")}`,
              params.defaultCategorySlug,
            ),
            basePrice,
            sourceUrl,
            imageUrl,
            galleryImageUrls: urls.slice(1, 4),
            license: `Imported Reference (${originHost})`,
          });
        }
        return {
          strategy: Array.isArray(json) ? "raw_json" : "shopify_json",
          sourceOrigin: originHost,
          scrapedAt: new Date().toISOString(),
          items: dedupeCandidates(items, limit),
          warnings,
        };
      }
    } catch {
      warnings.push("Không thể giải mã JSON, chuyển sang phân tích HTML.");
    }
  }

  // 2. CSV fallback when pasted without HTML tags
  if (!trimmed.includes("<html") && !trimmed.includes("<body") && trimmed.includes(",") && trimmed.includes("http")) {
    const csvItems = parseCsvRows(trimmed, params.defaultCategorySlug);
    if (csvItems.length > 0) {
      return {
        strategy: "raw_csv",
        sourceOrigin: originHost,
        scrapedAt: new Date().toISOString(),
        items: dedupeCandidates(csvItems, limit),
        warnings,
      };
    }
  }

  // 3. HTML extraction strategies
  const jsonLdItems = extractJsonLdProducts(
    params.body,
    params.url,
    originHost,
    params.defaultCategorySlug,
  );
  if (jsonLdItems.length >= 2) {
    return {
      strategy: "json_ld",
      sourceOrigin: originHost,
      scrapedAt: new Date().toISOString(),
      items: dedupeCandidates(jsonLdItems, limit),
      warnings,
    };
  }

  const cardItems = extractHtmlProductCards(
    params.body,
    params.url,
    originHost,
    params.defaultCategorySlug,
  );
  if (cardItems.length > 0) {
    return {
      strategy: "html_cards",
      sourceOrigin: originHost,
      scrapedAt: new Date().toISOString(),
      items: dedupeCandidates([...jsonLdItems, ...cardItems], limit),
      warnings,
    };
  }

  if (jsonLdItems.length > 0) {
    return {
      strategy: "json_ld",
      sourceOrigin: originHost,
      scrapedAt: new Date().toISOString(),
      items: dedupeCandidates(jsonLdItems, limit),
      warnings,
    };
  }

  // 4. OpenGraph single-product fallback
  const meta = extractMetaMap(params.body);
  const titleTag = params.body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "";
  const h1Tag = params.body.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || "";
  const ogTitle = decodeHtmlEntities(
    meta["og:title"] || meta["twitter:title"] || h1Tag || titleTag,
  );
  const ogImg = toAbsoluteHttpUrl(
    meta["og:image"] || meta["og:image:secure_url"] || meta["twitter:image"],
    params.url,
  );

  const ogItems: ScrapedCatalogCandidate[] = [];
  if (ogTitle && isUsableProductImage(ogImg)) {
    ogItems.push({
      title: ogTitle.slice(0, 180),
      description:
        decodeHtmlEntities(meta["og:description"] || meta["description"] || "") ||
        `Sản phẩm cào trực tiếp từ ${originHost}`,
      categorySlug: inferCategorySlug(ogTitle, params.defaultCategorySlug),
      basePrice: normalizePriceToVnd(
        meta["product:price:amount"] || meta["og:price:amount"] || "",
        meta["product:price:currency"] || meta["og:price:currency"] || "",
      ),
      sourceUrl: params.url,
      imageUrl: ogImg,
      galleryImageUrls: [],
      license: `Imported Reference (${originHost})`,
    });
  } else {
    warnings.push(
      "Không tìm thấy dữ liệu sản phẩm có ảnh hợp lệ trên trang này. Thử URL trang danh mục, trang chi tiết sản phẩm, hoặc dán CSV/HTML trực tiếp.",
    );
  }

  return {
    strategy: "opengraph",
    sourceOrigin: originHost,
    scrapedAt: new Date().toISOString(),
    items: ogItems,
    warnings,
  };
}

/** Scrape a public external product/collection URL safely via SSRF guard & Shopify auto-discovery. */
export async function scrapeExternalCatalogUrl(
  rawUrl: string,
  options: { limit?: number; categorySlug?: string } = {},
): Promise<ScrapePreviewResult> {
  const limit = Math.min(30, Math.max(1, options.limit || 12));
  const { response, finalUrl } = await safeExternalFetch(rawUrl, {
    headers: BROWSER_HEADERS,
    timeoutMs: 12000,
    maxRedirects: 3,
  });

  const body = await response.text();
  const cfMitigated = response.headers.get("cf-mitigated") || "";
  if (
    response.status === 403 ||
    response.status === 429 ||
    cfMitigated ||
    /cf-turnstile|Just a moment\.\.\.|g-recaptcha|hcaptcha/i.test(body.slice(0, 4000))
  ) {
    throw new AppError(
      422,
      "SCRAPE_PROTECTED_BY_SITE",
      "Trang nguồn đang bật cơ chế chống bot (Cloudflare/CAPTCHA) hoặc chặn máy chủ đọc tự động. Vui lòng chọn URL mở khác hoặc dán HTML/CSV trực tiếp.",
    );
  }
  if (!response.ok) {
    throw new AppError(
      502,
      "EXTERNAL_SCRAPE_FAILED",
      `Trang nguồn trả về mã lỗi HTTP ${response.status}.`,
    );
  }

  const contentType = (response.headers.get("content-type") || "text/html").toLowerCase();

  // Opportunistic Shopify JSON API check when scraping a Shopify storefront HTML page
  const looksLikeShopify =
    body.includes("Shopify.theme") ||
    body.includes("cdn.shopify.com") ||
    finalUrl.includes("/collections/") ||
    finalUrl.includes("myshopify.com");

  if (looksLikeShopify && contentType.includes("html")) {
    try {
      const u = new URL(finalUrl);
      const collectionMatch = u.pathname.match(/\/collections\/([^/]+)/);
      const productMatch = u.pathname.match(/\/products\/([^/]+)/);
      const shopifyJsonUrl = productMatch
        ? `${u.origin}/products/${productMatch[1]}.json`
        : collectionMatch
          ? `${u.origin}/collections/${collectionMatch[1]}/products.json?limit=${limit}`
          : `${u.origin}/products.json?limit=${limit}`;

      const jsonTry = await safeExternalFetch(shopifyJsonUrl, {
        headers: { ...BROWSER_HEADERS, Accept: "application/json" },
        timeoutMs: 8000,
        maxRedirects: 2,
      });
      if (jsonTry.response.ok && (jsonTry.response.headers.get("content-type") || "").includes("json")) {
        const jsonBody = await jsonTry.response.text();
        const parsedJson = parseExternalCatalogDocument({
          url: shopifyJsonUrl,
          contentType: "application/json",
          body: jsonBody,
          limit,
          defaultCategorySlug: options.categorySlug,
        });
        if (parsedJson.items.length > 0) {
          return parsedJson;
        }
      }
    } catch {
      // fall back seamlessly to HTML parser below
    }
  }

  return parseExternalCatalogDocument({
    url: finalUrl,
    contentType,
    body,
    limit,
    defaultCategorySlug: options.categorySlug,
  });
}

function detectRasterImageFormat(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.byteLength < 12) return null;
  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: "png", mime: "image/png" };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  // GIF: GIF87a / GIF89a
  if (buf.subarray(0, 4).toString("ascii") === "GIF8") {
    return { ext: "gif", mime: "image/gif" };
  }
  return null;
}

/**
 * Download an external product image cleanly via SSRF guard, verify binary magic bytes,
 * store in MinIO teecraft-public (for Storefront + 3D) and optionally teecraft-private (print seed),
 * and return the stored public object key prefixed with `public:`.
 */
export async function downloadAndPersistSeedImage(
  imageUrl: string,
  baseHash: string,
  variantIndex: number,
): Promise<{ publicImageKey: string; privateFileKey: string; byteLength: number } | null> {
  try {
    const { response } = await safeExternalFetch(imageUrl, {
      headers: IMAGE_HEADERS,
      timeoutMs: 10000,
      maxRedirects: 2,
    });
    if (!response.ok) return null;
    const lenHeader = Number(response.headers.get("content-length") || "0");
    if (lenHeader > 6 * 1024 * 1024) return null;

    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.byteLength < 64 || buf.byteLength > 6 * 1024 * 1024) return null;

    const detected = detectRasterImageFormat(buf);
    if (!detected) return null;

    const publicKey = `scraped/${baseHash.slice(0, 16)}-${variantIndex}.${detected.ext}`;
    const privateKey = `seed/imported/${baseHash.slice(0, 16)}-${variantIndex}.${detected.ext}`;

    // Upload to public bucket for storefront & 3D WebGL viewer
    await uploadPublicObject(publicKey, buf, detected.mime);

    // Best-effort copy into private bucket for seed print archive (only primary slot 0)
    if (variantIndex === 0) {
      await uploadPrivateObject(privateKey, buf, detected.mime).catch(() => {});
    }

    return {
      publicImageKey: `public:${publicKey}`,
      privateFileKey: privateKey,
      byteLength: buf.byteLength,
    };
  } catch {
    return null;
  }
}

/** Helper to persist a buffer uploaded by tests or custom local files into MinIO public bucket safely. */
export async function persistSeedBufferPreview(
  buf: Buffer,
  sourceKey: string,
): Promise<{ publicImageKey: string; mime: string } | null> {
  const detected = detectRasterImageFormat(buf);
  if (!detected) return null;
  const hash = sha256Hex(sourceKey);
  const publicKey = `scraped/${hash.slice(0, 16)}-0.${detected.ext}`;
  await uploadPublicObject(publicKey, buf, detected.mime);
  return { publicImageKey: `public:${publicKey}`, mime: detected.mime };
}

export function getPublicMediaBucketName(): string {
  return env.s3PublicBucket;
}
