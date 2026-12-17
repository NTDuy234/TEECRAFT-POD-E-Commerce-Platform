import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import { after, before, describe, test } from "node:test";
import { createApp } from "../src/app.js";
import { pool, query } from "../src/infra/db.js";
import { uploadPrivateObject, uploadPublicObject } from "../src/infra/minio.js";
import { redis } from "../src/infra/redis.js";
import {
  normalizePriceToVnd,
  parseExternalCatalogDocument,
  persistSeedBufferPreview,
} from "../src/modules/p1/catalog-scraper.js";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

let apiBase = "";
let apiServer: http.Server | null = null;
let container: ReturnType<typeof createApp>;

const cleanupDesignIds: string[] = [];

async function apiJson<T = any>(
  method: string,
  route: string,
  options: { token?: string; body?: unknown } = {},
): Promise<{ status: number; data: T }> {
  const res = await fetch(`${apiBase}${route}`, {
    method,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

describe("TeeCraft Stage E External Scraper, MinIO Public Media & Designer Real Mockup", () => {
  before(async () => {
    container = createApp();
    await new Promise<void>((resolve) => {
      apiServer = container.app.listen(0, "127.0.0.1", () => {
        const addr = apiServer!.address();
        const port = typeof addr === "object" && addr ? addr.port : 0;
        apiBase = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    for (const desId of cleanupDesignIds) {
      await query(
        `DELETE FROM product_variants WHERE product_id IN (SELECT product_id FROM products WHERE design_id = $1)`,
        [desId],
      ).catch(() => {});
      await query(`DELETE FROM products WHERE design_id = $1`, [desId]).catch(() => {});
      await query(`UPDATE designs SET current_version_id = NULL WHERE design_id = $1`, [desId]).catch(
        () => {},
      );
      await query(
        `DELETE FROM mockups WHERE version_id IN (SELECT version_id FROM design_versions WHERE design_id = $1)`,
        [desId],
      ).catch(() => {});
      await query(`DELETE FROM design_versions WHERE design_id = $1`, [desId]).catch(() => {});
      await query(`DELETE FROM designs WHERE design_id = $1`, [desId]).catch(() => {});
    }

    await container.p3Service.stopWorker();
    if (apiServer) {
      apiServer.closeAllConnections?.();
      await new Promise<void>((resolve) => apiServer!.close(() => resolve()));
    }
    await pool.end();
    redis.disconnect();
  });

  test("E1. Multi-strategy parser handles Shopify JSON, JSON-LD, HTML cards & CSV cleanly", () => {
    assert.equal(normalizePriceToVnd("$24.00", "USD"), 612000);
    assert.equal(normalizePriceToVnd("349.000 đ"), 349000);

    const shopifyParsed = parseExternalCatalogDocument({
      url: "https://shop.example.com/collections/tees",
      contentType: "application/json",
      body: JSON.stringify({
        products: [
          {
            title: "Saigon Neon Samurai Tee",
            body_html: "<p>Heavyweight cotton 250gsm</p>",
            handle: "saigon-neon-samurai-tee",
            product_type: "Streetwear",
            variants: [{ price: "14.00" }],
            images: [
              { src: "https://cdn.example.com/samurai-front.jpg" },
              { src: "https://cdn.example.com/samurai-back.jpg" },
            ],
          },
        ],
      }),
    });
    assert.equal(shopifyParsed.strategy, "shopify_json");
    assert.equal(shopifyParsed.items.length, 1);
    assert.equal(shopifyParsed.items[0].categorySlug, "nghe-thuat-viet");
    assert.equal(shopifyParsed.items[0].basePrice, 357000);
    assert.equal(shopifyParsed.items[0].galleryImageUrls.length, 1);

    const htmlParsed = parseExternalCatalogDocument({
      url: "https://podstore.example.com/tees",
      contentType: "text/html",
      body: `
        <html><head>
          <script type="application/ld+json">
            {"@context":"https://schema.org","@type":"ItemList","itemListElement":[
              {"@type":"Product","name":"Minimalist Wave Tee","image":"https://cdn.example.com/wave.png","offers":{"price":"299000","priceCurrency":"VND"}},
              {"@type":"Product","name":"Retro 1995 Cassette Tee","image":"https://cdn.example.com/retro.png","offers":{"price":"15.00","priceCurrency":"USD"}}
            ]}
          </script>
        </head><body></body></html>
      `,
    });
    assert.equal(htmlParsed.strategy, "json_ld");
    assert.equal(htmlParsed.items.length, 2);
    assert.equal(htmlParsed.items[0].basePrice, 299000);
    assert.equal(htmlParsed.items[1].categorySlug, "cam-hung-hoai-co");

    const csvParsed = parseExternalCatalogDocument({
      url: "https://teecraft.vn/csv",
      contentType: "text/plain",
      body: `title,price,categorySlug,imageUrl,sourceUrl,license\nCyber Cat Hoodie,389000,van-hoa-gen-z,https://cdn.example.com/cat.png,https://example.com/cat,CC0`,
    });
    assert.equal(csvParsed.strategy, "raw_csv");
    assert.equal(csvParsed.items[0].title, "Cyber Cat Hoodie");
  });

  test("E2. SSRF protection, RBAC, MinIO /api/media streaming, seeded & designer real images", async () => {
    const adminLogin = await apiJson<{ token: string }>("POST", "/api/auth/login", {
      body: { email: "admin@teecraft.vn", password: "teecraft123" },
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;

    const custLogin = await apiJson<{ token: string }>("POST", "/api/auth/login", {
      body: { email: "minhanh@example.com", password: "teecraft123" },
    });
    assert.equal(custLogin.status, 200);

    // 1. RBAC: customer cannot trigger scrape-preview
    const forbCust = await apiJson("POST", "/api/admin/catalog/scrape-preview", {
      token: custLogin.data.token,
      body: { rawHtml: "<h1>test</h1>" },
    });
    assert.equal(forbCust.status, 403);

    // 2. SSRF: admin blocked from internal loopback / cloud metadata URLs
    for (const badUrl of [
      "http://127.0.0.1:4010/health",
      "http://169.254.169.254/latest/meta-data",
      "http://[::ffff:127.0.0.1]/secret",
      "http://localhost:5432/",
    ]) {
      const ssrf = await apiJson("POST", "/api/admin/catalog/scrape-preview", {
        token: adminToken,
        body: { url: badUrl },
      });
      assert.equal(ssrf.status, 403, `Expected 403 for SSRF URL ${badUrl}`);
    }

    // 3. Path traversal & private prefix guard on /api/media
    const badMedia = await fetch(`${apiBase}/api/media/private/secret.png`);
    assert.equal(badMedia.status, 400);
    const traversalMedia = await fetch(`${apiBase}/api/media/scraped/../secret.png`);
    assert.equal(traversalMedia.status, 400);

    // 4. API scrape-preview parses pasted HTML cards
    const previewRes = await apiJson("POST", "/api/admin/catalog/scrape-preview", {
      token: adminToken,
      body: {
        rawHtml: `<div class="product-card"><img src="https://cdn.example.com/urban-tee.png" alt="Đô Thị Ánh Sáng Tee"/><h3>Đô Thị Ánh Sáng Tee</h3><span>339.000đ</span><a href="https://shop.example.com/p/do-thi">Xem</a></div>`,
      },
    });
    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.data.strategy, "html_cards");
    assert.equal(previewRes.data.items.length, 1);

    // 5. Real MinIO public image streaming + P2 API exposure
    const stamp = Date.now();
    const persistedPrimary = await persistSeedBufferPreview(PNG_1X1, `e2e-primary-${stamp}`);
    const persistedExtraKey = `scraped/e2e-extra-${stamp}.png`;
    await uploadPublicObject(persistedExtraKey, PNG_1X1, "image/png");
    assert.ok(persistedPrimary?.publicImageKey.startsWith("public:scraped/"));

    const mediaSlug = persistedPrimary!.publicImageKey.replace(/^public:/, "");
    const mediaRes = await fetch(`${apiBase}/api/media/${mediaSlug}`);
    assert.equal(mediaRes.status, 200);
    assert.equal(mediaRes.headers.get("content-type"), "image/png");
    assert.equal(mediaRes.headers.get("cross-origin-resource-policy"), "cross-origin");
    assert.equal(mediaRes.headers.get("access-control-allow-origin"), "*");

    // Seed clean row pointing to persisted public MinIO mockup & verify Storefront P2 returns public_image_url + extra_images
    const desId = crypto.randomUUID();
    const verId = crypto.randomUUID();
    const mokPrimaryId = crypto.randomUUID();
    const mokExtraId = crypto.randomUUID();
    cleanupDesignIds.push(desId);

    const metaRes = await query<{ designer_profile_id: string }>(
      `SELECT designer_profile_id FROM designer_profiles LIMIT 1`,
    );
    const catRes = await query<{ category_id: string }>(`SELECT category_id FROM categories LIMIT 1`);
    const blankRes = await query<{ blank_product_id: string }>(
      `SELECT blank_product_id FROM blank_products WHERE status = 'ACTIVE' LIMIT 1`,
    );
    const title = `Scraped Real Photo Tee #${stamp}`;
    await query(
      `INSERT INTO designs (design_id, designer_id, category_id, title, description, base_price, source_type, source_url, license, status, published_at)
       VALUES ($1, $2, $3, $4, 'Real MinIO image test', 345000, 'SEED_IMPORT', $5, 'Commercial Verified', 'Published', NOW())`,
      [
        desId,
        metaRes.rows[0].designer_profile_id,
        catRes.rows[0].category_id,
        title,
        `https://example.com/item/${stamp}`,
      ],
    );
    await query(
      `INSERT INTO design_versions (version_id, design_id, version_no, file_key, file_hash, file_format, file_size_bytes, width_px, height_px, dpi)
       VALUES ($1, $2, 1, $3, $4, 'PNG', 4096, 3000, 3600, 300)`,
      [
        verId,
        desId,
        `seed/imported/${stamp}.png`,
        crypto.createHash("sha256").update(`stage-e-${stamp}`).digest("hex"),
      ],
    );
    await query(`UPDATE designs SET current_version_id = $2 WHERE design_id = $1`, [desId, verId]);
    await query(
      `INSERT INTO mockups (mockup_id, version_id, blank_product_id, image_key, placement, color, is_primary)
       VALUES ($1, $2, $3, $4, 'FRONT', 'Đen Classic', TRUE)`,
      [mokPrimaryId, verId, blankRes.rows[0].blank_product_id, persistedPrimary!.publicImageKey],
    );
    await query(
      `INSERT INTO mockups (mockup_id, version_id, blank_product_id, image_key, placement, color, is_primary)
       VALUES ($1, $2, $3, $4, 'FRONT', 'Đen Classic', FALSE)`,
      [mokExtraId, verId, blankRes.rows[0].blank_product_id, `public:${persistedExtraKey}`],
    );
    await container.p2Service.publishDesignToCatalog({
      designId: desId,
      versionId: verId,
      mockupId: mokPrimaryId,
      blankProductId: blankRes.rows[0].blank_product_id,
      title,
      basePrice: 345000,
      publishedAt: new Date().toISOString(),
    });

    const listRes = await apiJson<{ items: Array<{ product_id: string; public_image_url: string | null }> }>(
      "GET",
      `/api/shop/products?search=${encodeURIComponent(title)}`,
    );
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.items.length, 1);
    const listed = listRes.data.items[0];
    assert.equal(listed.public_image_url, `/api/media/${mediaSlug}`);

    const detailRes = await apiJson<{
      public_image_url: string | null;
      extra_images: string[];
    }>("GET", `/api/shop/products/${listed.product_id}`);
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.data.public_image_url, `/api/media/${mediaSlug}`);
    assert.deepEqual(detailRes.data.extra_images, [`/api/media/${persistedExtraKey}`]);

    // 6. Designer saveMockup copies private artwork into public bucket for storefront rendering
    const desDesignId = crypto.randomUUID();
    const desVerId = crypto.randomUUID();
    cleanupDesignIds.push(desDesignId);
    const designerUser = await query<{ user_id: string; designer_profile_id: string }>(
      `SELECT u.user_id, dp.designer_profile_id
       FROM users u JOIN designer_profiles dp ON dp.user_id = u.user_id
       LIMIT 1`,
    );
    const privKey = `designs/stage-e-designer-${stamp}.png`;
    await uploadPrivateObject(privKey, PNG_1X1, "image/png");
    await query(
      `INSERT INTO designs (design_id, designer_id, category_id, title, description, base_price, source_type, license, status)
       VALUES ($1, $2, $3, $4, 'Designer upload preview copy test', 329000, 'DESIGNER_UPLOAD', 'Original', 'Draft')`,
      [
        desDesignId,
        designerUser.rows[0].designer_profile_id,
        catRes.rows[0].category_id,
        `Designer Art #${stamp}`,
      ],
    );
    await query(
      `INSERT INTO design_versions (version_id, design_id, version_no, file_key, file_hash, file_format, file_size_bytes, width_px, height_px, dpi)
       VALUES ($1, $2, 1, $3, $4, 'PNG', 4096, 3000, 3600, 300)`,
      [
        desVerId,
        desDesignId,
        privKey,
        crypto.createHash("sha256").update(`stage-e-des-${stamp}`).digest("hex"),
      ],
    );
    await query(`UPDATE designs SET current_version_id = $2 WHERE design_id = $1`, [
      desDesignId,
      desVerId,
    ]);

    const mockupResult = await container.p1Service.saveMockup({
      userId: designerUser.rows[0].user_id,
      designId: desDesignId,
      blankProductId: blankRes.rows[0].blank_product_id,
      placement: "FRONT",
      color: "Đen Classic",
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      rotationDeg: 0,
    });
    assert.equal(mockupResult.imageKey, `public:mockups/${desDesignId}-${desVerId}.png`);
  });
});
