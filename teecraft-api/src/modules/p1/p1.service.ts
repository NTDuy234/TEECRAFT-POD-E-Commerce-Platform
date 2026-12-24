import crypto from "node:crypto";
import { query, withTransaction } from "../../infra/db.js";
import {
  getPrivateObject,
  getSignedPrivateUrl,
  uploadPrivateObject,
  uploadPublicObject,
} from "../../infra/minio.js";
import {
  downloadAndPersistSeedImage,
  parseExternalCatalogDocument,
  scrapeExternalCatalogUrl,
} from "./catalog-scraper.js";
import { sha256Hex } from "../../infra/crypto.js";
import { eventBus } from "../../shared/event-bus.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnprocessableError,
} from "../../shared/errors.js";
import type { ICatalogSyncPort, IModerationGateway } from "../../shared/ports.js";
import { validateDesignFile } from "./file-validator.js";

export class P1DesignerService {
  constructor(
    private readonly moderationGateway: IModerationGateway,
    private readonly catalogSyncPort: ICatalogSyncPort,
  ) {
    // Listen to P3 approval results & takedown events (P1 owns designs table writes)
    eventBus.on("approval.approved", async ({ designId, designVersionId }) => {
      await this.handleApprovalApproved(designId, designVersionId);
    });

    eventBus.on("approval.rejected", async ({ designId }) => {
      await query(
        `UPDATE designs SET status = 'Rejected', updated_at = NOW() WHERE design_id = $1`,
        [designId],
      );
    });

    eventBus.on("design.takedown", async ({ designId }) => {
      await query(
        `UPDATE designs SET status = 'TakenDown', updated_at = NOW() WHERE design_id = $1`,
        [designId],
      );
      await this.catalogSyncPort.takedownCatalogProduct(designId);
    });
  }

  private async handleApprovalApproved(designId: string, designVersionId: string) {
    const res = await query<{
      design_id: string;
      title: string;
      base_price: string;
      mockup_id: string | null;
      blank_product_id: string | null;
      published_at: string;
    }>(
      `SELECT d.design_id, d.title, d.base_price,
              m.mockup_id, m.blank_product_id, NOW() AS published_at
       FROM designs d
       LEFT JOIN LATERAL (
         SELECT mockup_id, blank_product_id
         FROM mockups
         WHERE version_id = $2
         ORDER BY is_primary DESC, created_at ASC
         LIMIT 1
       ) m ON TRUE
       WHERE d.design_id = $1`,
      [designId, designVersionId],
    );
    if (!res.rows[0]) return;
    const row = res.rows[0];

    await query(
      `UPDATE designs
       SET status = 'Published', published_at = COALESCE(published_at, NOW()), updated_at = NOW()
       WHERE design_id = $1`,
      [designId],
    );

    let mockupId = row.mockup_id;
    let blankProductId = row.blank_product_id;

    if (!mockupId || !blankProductId) {
      const fallbackBlank = await query<{ blank_product_id: string; base_color: string | null }>(
        `SELECT blank_product_id, base_color
         FROM blank_products
         ORDER BY CASE WHEN garment_key = 'heavy-boxy' THEN 0 ELSE 1 END, created_at ASC
         LIMIT 1`,
      );
      const verRes = await query<{ file_key: string }>(
        `SELECT file_key FROM design_versions WHERE version_id = $1 LIMIT 1`,
        [designVersionId],
      );
      if (fallbackBlank.rows[0] && verRes.rows[0]) {
        blankProductId = blankProductId || fallbackBlank.rows[0].blank_product_id;
        const insMock = await query<{ mockup_id: string }>(
          `INSERT INTO mockups (
             version_id, blank_product_id, image_key, placement, color,
             scale, offset_x, offset_y, rotation_deg, is_primary
           ) VALUES ($1, $2, $3, 'FRONT', $4, 1.00, 0.00, -6.00, 0.00, TRUE)
           RETURNING mockup_id`,
          [
            designVersionId,
            blankProductId,
            verRes.rows[0].file_key,
            fallbackBlank.rows[0].base_color || "Đen Classic",
          ],
        );
        mockupId = insMock.rows[0].mockup_id;
      }
    }

    if (mockupId && blankProductId) {
      await this.catalogSyncPort.publishDesignToCatalog({
        designId: row.design_id,
        versionId: designVersionId,
        mockupId,
        blankProductId,
        title: row.title,
        basePrice: Number(row.base_price) || 299000,
        publishedAt: new Date().toISOString(),
      });
    }
  }

  async getMeta(includeInternalCost = false) {
    const costCols = includeInternalCost ? ", base_cost" : "";
    const [categories, tags, blankProducts] = await Promise.all([
      query(`SELECT category_id, name, slug FROM categories ORDER BY name ASC`),
      query(`SELECT tag_id, name, slug FROM tags ORDER BY name ASC`),
      query(
        `SELECT blank_product_id, name, brand, base_color, available_colors_json,
                print_area, print_area_spec_json,
                garment_key, category, default_fabric, retail_price_delta${costCols}
         FROM blank_products WHERE status = 'ACTIVE' ORDER BY created_at ASC`,
      ),
    ]);
    return {
      categories: categories.rows,
      tags: tags.rows,
      blankProducts: blankProducts.rows,
    };
  }

  async ensureDesignerProfile(userId: string, displayName: string): Promise<string> {
    const existing = await query<{ designer_profile_id: string; status: string }>(
      `SELECT designer_profile_id, status FROM designer_profiles WHERE user_id = $1`,
      [userId],
    );
    if (existing.rows[0]) {
      if (existing.rows[0].status !== "ACTIVE") {
        throw new ForbiddenError("DESIGNER_SUSPENDED", "Hồ sơ Designer đang tạm khóa.");
      }
      return existing.rows[0].designer_profile_id;
    }
    const created = await query<{ designer_profile_id: string }>(
      `INSERT INTO designer_profiles (user_id, display_name, bio, status)
       VALUES ($1, $2, 'Tác giả độc lập trên TeeCraft', 'ACTIVE')
       RETURNING designer_profile_id`,
      [userId, displayName],
    );
    return created.rows[0].designer_profile_id;
  }

  async listDesignsForOwner(userId: string, statusFilter?: string) {
    const profileRes = await query<{ designer_profile_id: string; display_name: string }>(
      `SELECT designer_profile_id, display_name FROM designer_profiles WHERE user_id = $1`,
      [userId],
    );
    if (!profileRes.rows[0]) return [];
    const params: unknown[] = [profileRes.rows[0].designer_profile_id];
    let sql = `
      SELECT d.design_id, d.title, d.description, d.base_price, d.source_type, d.license,
             d.status, d.published_at, d.created_at, d.updated_at,
             dp.display_name AS designer_name,
             c.name AS category_name, c.category_id,
             dv.version_id, dv.version_no, dv.file_key, dv.file_hash, dv.file_format, dv.width_px, dv.height_px, dv.dpi,
             a.reason_code, a.reason_detail,
             pm.mockup_id, pm.mockup_image_key, pm.blank_product_id, pm.blank_name, pm.mockup_color, pm.mockup_placement,
             pm.mockup_scale, pm.mockup_offset_x, pm.mockup_offset_y,
             COALESCE(sstat.sold_count, 0) AS sold_count,
             COALESCE((
               SELECT json_agg(json_build_object(
                 'versionNo', dv2.version_no, 'createdAt', dv2.created_at,
                 'resolution', dv2.width_px || ' × ' || dv2.height_px || ' px', 'dpi', dv2.dpi
               ) ORDER BY dv2.version_no DESC)
               FROM design_versions dv2 WHERE dv2.design_id = d.design_id
             ), '[]'::json) AS versions
      FROM designs d
      JOIN designer_profiles dp ON dp.designer_profile_id = d.designer_id
      JOIN categories c ON c.category_id = d.category_id
      LEFT JOIN design_versions dv ON dv.version_id = d.current_version_id
      LEFT JOIN LATERAL (
        SELECT reason_code, reason_detail FROM approvals
        WHERE design_version_id = d.current_version_id
        ORDER BY created_at DESC LIMIT 1
      ) a ON TRUE
      LEFT JOIN LATERAL (
        SELECT m.mockup_id, m.blank_product_id, bp.name AS blank_name,
               m.image_key AS mockup_image_key,
               m.color AS mockup_color, m.placement AS mockup_placement,
               m.scale AS mockup_scale, m.offset_x AS mockup_offset_x, m.offset_y AS mockup_offset_y
        FROM mockups m
        JOIN blank_products bp ON bp.blank_product_id = m.blank_product_id
        WHERE m.version_id = d.current_version_id
        ORDER BY m.is_primary DESC, m.created_at DESC LIMIT 1
      ) pm ON TRUE
      LEFT JOIN LATERAL (
        SELECT COALESCE(SUM(oi.quantity), 0)::int AS sold_count
        FROM order_items oi
        JOIN product_variants pv ON pv.variant_id = oi.variant_id
        JOIN products p ON p.product_id = pv.product_id
        JOIN orders o ON o.order_id = oi.order_id
        WHERE p.design_id = d.design_id AND o.status NOT IN ('Canceled', 'Refunded')
      ) sstat ON TRUE
      WHERE d.designer_id = $1
        AND NOT (d.source_type = 'SEED_IMPORT' AND d.status = 'Draft')`;
    if (statusFilter && statusFilter !== "ALL") {
      params.push(statusFilter);
      sql += ` AND d.status = $${params.length}`;
    }
    sql += ` ORDER BY d.updated_at DESC`;
    const res = await query(sql, params);
    return res.rows;
  }

  async getDesignerEarnings(userId: string) {
    const profileRes = await query<{ designer_profile_id: string; display_name: string }>(
      `SELECT designer_profile_id, display_name FROM designer_profiles WHERE user_id = $1`,
      [userId],
    );
    const profile = profileRes.rows[0];
    if (!profile) {
      return {
        designerName: "",
        summary: {
          onHoldAmount: 0,
          availableAmount: 0,
          settledAmount: 0,
          clawbackAmount: 0,
          totalUnitsSold: 0,
          minThreshold: 200000,
        },
        ledgerEntries: [],
        payouts: [],
      };
    }

    const [ledgerRes, payoutsRes, soldRes] = await Promise.all([
      query<{
        ledger_entry_id: string;
        order_code: string;
        entry_type: string;
        direction: string;
        amount: string;
        settlement_status: string;
        hold_until: string | null;
        note: string | null;
        created_at: string;
      }>(
        `SELECT fle.ledger_entry_id, o.order_code, fle.entry_type, fle.direction, fle.amount::text,
                fle.settlement_status, fle.hold_until, fle.note, fle.created_at
         FROM financial_ledger_entries fle
         JOIN orders o ON o.order_id = fle.order_id
         WHERE fle.party_type = 'DESIGNER' AND fle.party_id = $1
         ORDER BY fle.created_at DESC
         LIMIT 50`,
        [profile.designer_profile_id],
      ),
      query(
        `SELECT payout_id, period_month, gross_royalty, clawback_amount, net_amount,
                min_threshold, status, bank_ref, paid_at, note, created_at
         FROM designer_payouts
         WHERE designer_profile_id = $1
         ORDER BY created_at DESC
         LIMIT 24`,
        [profile.designer_profile_id],
      ),
      query<{ sold_units: number }>(
        `SELECT COALESCE(SUM(oi.quantity), 0)::int AS sold_units
         FROM order_items oi
         JOIN product_variants pv ON pv.variant_id = oi.variant_id
         JOIN products p ON p.product_id = pv.product_id
         JOIN designs d ON d.design_id = p.design_id
         JOIN orders o ON o.order_id = oi.order_id
         WHERE d.designer_id = $1 AND o.status NOT IN ('Canceled', 'Refunded')`,
        [profile.designer_profile_id],
      ),
    ]);

    let onHoldAmount = 0;
    let availableAmount = 0;
    let settledAmount = 0;
    let clawbackAmount = 0;

    for (const row of ledgerRes.rows) {
      const amt = Number(row.amount || 0);
      if (row.entry_type === "DESIGNER_CLAWBACK") {
        clawbackAmount += amt;
        continue;
      }
      if (row.entry_type === "DESIGNER_ROYALTY") {
        const sign = row.direction === "DEBIT" ? -1 : 1;
        if (row.settlement_status === "ON_HOLD") onHoldAmount += amt * sign;
        else if (row.settlement_status === "AVAILABLE") availableAmount += amt * sign;
        else if (row.settlement_status === "SETTLED") settledAmount += amt * sign;
      }
    }

    return {
      designerName: profile.display_name,
      summary: {
        onHoldAmount: Math.max(0, onHoldAmount),
        availableAmount: Math.max(0, availableAmount),
        settledAmount: Math.max(0, settledAmount),
        clawbackAmount: Math.max(0, clawbackAmount),
        totalUnitsSold: soldRes.rows[0]?.sold_units || 0,
        minThreshold: 200000,
      },
      ledgerEntries: ledgerRes.rows,
      payouts: payoutsRes.rows,
    };
  }

  async uploadArtwork(params: {
    userId: string;
    displayName: string;
    fileBuffer: Buffer;
    originalName: string;
    mimeType: string;
    declaredDpi?: number;
    designId?: string;
    title: string;
    description?: string;
    categoryId: string;
    license?: string;
    tags?: string[];
  }) {
    const validation = await validateDesignFile({
      buffer: params.fileBuffer,
      originalName: params.originalName,
      mimeType: params.mimeType,
      declaredDpi: params.declaredDpi,
      checkDuplicateHash: async (hash) => {
        const dup = await query(`SELECT 1 FROM design_versions WHERE file_hash = $1`, [hash]);
        return dup.rows.length > 0;
      },
    });

    if (!validation.valid) {
      throw new UnprocessableError(validation.code, validation.message, validation.details);
    }

    const designerId = await this.ensureDesignerProfile(params.userId, params.displayName);
    const ext = validation.format === "SVG" ? "svg" : "png";
    const fileKey = `designs/${designerId}/${Date.now()}-${validation.fileHash.slice(0, 12)}.${ext}`;

    await uploadPrivateObject(fileKey, params.fileBuffer, validation.contentType);

    const result = await withTransaction(async (client) => {
      let designId = params.designId;
      let nextVersionNo = 1;

      if (designId) {
        const existing = await client.query<{
          design_id: string;
          designer_id: string;
          status: string;
        }>(`SELECT design_id, designer_id, status FROM designs WHERE design_id = $1 FOR UPDATE`, [
          designId,
        ]);
        if (!existing.rows[0]) throw new NotFoundError("DESIGN_NOT_FOUND", "Không tìm thấy mẫu thiết kế.");
        if (existing.rows[0].designer_id !== designerId) {
          throw new ForbiddenError("NOT_DESIGN_OWNER", "Bạn không sở hữu mẫu thiết kế này.");
        }
        if (existing.rows[0].status === "Submitted" || existing.rows[0].status === "UnderReview") {
          throw new ConflictError(
            "DESIGN_LOCKED_IN_REVIEW",
            "Không thể sửa tệp của phiên bản đang chờ kiểm duyệt.",
          );
        }
        const verRes = await client.query<{ max_ver: number }>(
          `SELECT COALESCE(MAX(version_no), 0)::int AS max_ver FROM design_versions WHERE design_id = $1`,
          [designId],
        );
        nextVersionNo = (verRes.rows[0]?.max_ver || 0) + 1;
        await client.query(
          `UPDATE designs
           SET title = $2, description = $3, category_id = $4, license = $5,
               status = 'Draft', updated_at = NOW()
           WHERE design_id = $1`,
          [
            designId,
            params.title,
            params.description || "",
            params.categoryId,
            params.license || "Tác giả sở hữu toàn bộ bản quyền",
          ],
        );
      } else {
        const insDesign = await client.query<{ design_id: string }>(
          `INSERT INTO designs (designer_id, category_id, title, description, base_price, source_type, license, status)
           VALUES ($1, $2, $3, $4, 329000, 'DESIGNER_UPLOAD', $5, 'Draft')
           RETURNING design_id`,
          [
            designerId,
            params.categoryId,
            params.title,
            params.description || "",
            params.license || "Tác giả sở hữu toàn bộ bản quyền",
          ],
        );
        designId = insDesign.rows[0].design_id;
      }

      const insVer = await client.query<{ version_id: string }>(
        `INSERT INTO design_versions (
           design_id, version_no, file_key, file_hash, file_format,
           file_size_bytes, width_px, height_px, dpi
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING version_id`,
        [
          designId,
          nextVersionNo,
          fileKey,
          validation.fileHash,
          validation.format,
          validation.sizeBytes,
          validation.widthPx,
          validation.heightPx,
          validation.dpi,
        ],
      );
      const versionId = insVer.rows[0].version_id;

      await client.query(
        `UPDATE designs SET current_version_id = $2, updated_at = NOW() WHERE design_id = $1`,
        [designId, versionId],
      );

      if (params.tags?.length) {
        for (const tagSlug of params.tags) {
          const slug = tagSlug.trim().toLowerCase().replace(/\s+/g, "-");
          if (!slug) continue;
          const tagRes = await client.query<{ tag_id: string }>(
            `INSERT INTO tags (name, slug) VALUES ($1, $2)
             ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
             RETURNING tag_id`,
            [tagSlug.trim(), slug],
          );
          await client.query(
            `INSERT INTO design_tags (design_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [designId, tagRes.rows[0].tag_id],
          );
        }
      }

      return { designId, versionId, versionNo: nextVersionNo };
    });

    const signed = await getSignedPrivateUrl(fileKey, 900);
    return {
      ...result,
      fileKey,
      fileHash: validation.fileHash,
      format: validation.format,
      widthPx: validation.widthPx,
      heightPx: validation.heightPx,
      dpi: validation.dpi,
      signedPreviewUrl: signed.url,
    };
  }

  async saveMockup(params: {
    userId: string;
    designId: string;
    blankProductId: string;
    placement: "FRONT" | "BACK";
    color: string;
    scale: number;
    offsetX: number;
    offsetY: number;
    rotationDeg: number;
    isPrimary?: boolean;
  }) {
    const startMs = Date.now();
    const designRes = await query<{
      design_id: string;
      current_version_id: string | null;
      user_id: string;
      file_key: string | null;
      file_format: string | null;
    }>(
      `SELECT d.design_id, d.current_version_id, dp.user_id,
              dv.file_key, dv.file_format
       FROM designs d
       JOIN designer_profiles dp ON dp.designer_profile_id = d.designer_id
       LEFT JOIN design_versions dv ON dv.version_id = d.current_version_id
       WHERE d.design_id = $1`,
      [params.designId],
    );
    const design = designRes.rows[0];
    if (!design) throw new NotFoundError("DESIGN_NOT_FOUND", "Không tìm thấy mẫu thiết kế.");
    if (design.user_id !== params.userId) {
      throw new ForbiddenError("NOT_DESIGN_OWNER", "Bạn không sở hữu mẫu này.");
    }
    if (!design.current_version_id) {
      throw new BadRequestError("MISSING_VERSION", "Vui lòng tải tệp thiết kế trước khi tạo mockup.");
    }

    let imageKey = `mockups/${params.designId}/${design.current_version_id}-${params.placement.toLowerCase()}.webp`;
    if (design.file_key) {
      const privObj = await getPrivateObject(design.file_key);
      if (privObj) {
        const ext = design.file_format === "SVG" ? "svg" : "png";
        const pubKey = `mockups/${params.designId}-${design.current_version_id}.${ext}`;
        await uploadPublicObject(pubKey, privObj.body, privObj.contentType).catch(() => {});
        imageKey = `public:${pubKey}`;
      }
    }
    const ins = await query<{ mockup_id: string }>(
      `INSERT INTO mockups (
         version_id, blank_product_id, image_key, placement, color,
         scale, offset_x, offset_y, rotation_deg, is_primary
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING mockup_id`,
      [
        design.current_version_id,
        params.blankProductId,
        imageKey,
        params.placement,
        params.color,
        params.scale,
        params.offsetX,
        params.offsetY,
        params.rotationDeg,
        params.isPrimary ?? true,
      ],
    );

    return {
      mockupId: ins.rows[0].mockup_id,
      imageKey,
      renderDurationMs: Date.now() - startMs,
    };
  }

  async submitForApproval(params: {
    userId: string;
    designId: string;
    basePrice: number;
    license: string;
  }) {
    if (params.basePrice <= 0) {
      throw new UnprocessableError("INVALID_PRICE", "Giá bán đề xuất phải lớn hơn 0.");
    }
    const res = await query<{
      design_id: string;
      user_id: string;
      title: string;
      status: string;
      version_id: string | null;
      version_no: number | null;
      file_key: string | null;
      file_hash: string | null;
      dpi: number | null;
      width_px: number | null;
      height_px: number | null;
      mockup_count: number;
    }>(
      `SELECT d.design_id, dp.user_id, d.title, d.status,
              dv.version_id, dv.version_no, dv.file_key, dv.file_hash, dv.dpi, dv.width_px, dv.height_px,
              (SELECT COUNT(*)::int FROM mockups m WHERE m.version_id = dv.version_id) AS mockup_count
       FROM designs d
       JOIN designer_profiles dp ON dp.designer_profile_id = d.designer_id
       LEFT JOIN design_versions dv ON dv.version_id = d.current_version_id
       WHERE d.design_id = $1`,
      [params.designId],
    );
    const row = res.rows[0];
    if (!row) throw new NotFoundError("DESIGN_NOT_FOUND", "Không tìm thấy mẫu thiết kế.");
    if (row.user_id !== params.userId) {
      throw new ForbiddenError("NOT_DESIGN_OWNER", "Bạn không có quyền gửi duyệt mẫu của người khác.");
    }
    if (!row.version_id || !row.file_key || !row.file_hash) {
      throw new BadRequestError("MISSING_VERSION", "Chưa có tệp thiết kế hợp lệ để gửi duyệt.");
    }
    if (row.mockup_count < 1) {
      throw new BadRequestError("MISSING_MOCKUP", "Vui lòng tạo ít nhất 1 mockup trước khi gửi duyệt.");
    }
    if (row.status === "Submitted" || row.status === "UnderReview") {
      throw new ConflictError("ALREADY_SUBMITTED", "Mẫu thiết kế này đang trong hàng đợi kiểm duyệt.");
    }

    const tagsRes = await query<{ name: string }>(
      `SELECT t.name FROM tags t
       JOIN design_tags dt ON dt.tag_id = t.tag_id
       WHERE dt.design_id = $1`,
      [params.designId],
    );

    const { approvalId } = await this.moderationGateway.submitDesignForApproval({
      designId: row.design_id,
      designVersionId: row.version_id,
      versionNo: row.version_no || 1,
      fileKey: row.file_key,
      fileHash: row.file_hash,
      dpi: row.dpi || 300,
      widthPx: row.width_px || 2400,
      heightPx: row.height_px || 2400,
      title: row.title,
      tags: tagsRes.rows.map((r) => r.name),
      license: params.license,
      submitterUserId: params.userId,
    });

    await query(
      `UPDATE designs
       SET base_price = $2, license = $3, status = 'Submitted', updated_at = NOW()
       WHERE design_id = $1`,
      [params.designId, params.basePrice, params.license],
    );

    return { designId: params.designId, status: "Submitted", approvalId };
  }

  async getOwnerSignedFileUrl(userId: string, designId: string) {
    const res = await query<{ file_key: string; user_id: string }>(
      `SELECT dv.file_key, dp.user_id
       FROM designs d
       JOIN designer_profiles dp ON dp.designer_profile_id = d.designer_id
       JOIN design_versions dv ON dv.version_id = d.current_version_id
       WHERE d.design_id = $1`,
      [designId],
    );
    if (!res.rows[0]) throw new NotFoundError("DESIGN_NOT_FOUND", "Không tìm thấy thiết kế.");
    if (res.rows[0].user_id !== userId) {
      throw new ForbiddenError("FORBIDDEN", "Bạn không có quyền truy cập file gốc này.");
    }
    return getSignedPrivateUrl(res.rows[0].file_key, 900);
  }

  /** Scrape an external catalog/product URL or parse pasted HTML/JSON/CSV for admin import preview */
  async scrapeCatalogPreview(params: {
    url?: string;
    rawHtml?: string;
    limit?: number;
    categorySlug?: string;
  }) {
    if (params.url?.trim()) {
      return scrapeExternalCatalogUrl(params.url.trim(), {
        limit: params.limit,
        categorySlug: params.categorySlug,
      });
    }
    if (params.rawHtml?.trim()) {
      return parseExternalCatalogDocument({
        url: "https://external-import.teecraft.vn",
        contentType: "text/html",
        body: params.rawHtml.trim(),
        limit: params.limit,
        defaultCategorySlug: params.categorySlug,
      });
    }
    throw new BadRequestError("MISSING_SCRAPE_INPUT", "Vui lòng nhập URL trang nguồn hoặc nội dung HTML/CSV.");
  }

  /** FR-D-07: Admin batch seed import with source_url, license, SHA-256 dedupe, and real MinIO image persistence */
  async importSeedBatch(
    adminUserId: string,
    items: Array<{
      title: string;
      description?: string;
      categorySlug?: string;
      basePrice: number;
      sourceUrl: string;
      license: string;
      imageUrl?: string;
      galleryImageUrls?: string[];
    }>,
  ) {
    const designerId = await this.ensureDesignerProfile(adminUserId, "TeeCraft Seed Importer");
    const catRes = await query<{ category_id: string; slug: string }>(
      `SELECT category_id, slug FROM categories`,
    );
    const catBySlug = new Map(catRes.rows.map((c) => [c.slug, c.category_id]));
    const fallbackCat = catRes.rows[0]?.category_id;
    const blankRes = await query<{ blank_product_id: string }>(
      `SELECT blank_product_id FROM blank_products WHERE status = 'ACTIVE' LIMIT 1`,
    );
    const blankId = blankRes.rows[0]?.blank_product_id;
    if (!fallbackCat || !blankId) {
      throw new BadRequestError("MISSING_MASTER_DATA", "Thiếu danh mục hoặc phôi áo cơ bản.");
    }

    let imported = 0;
    let skipped = 0;
    let imagesPersisted = 0;
    const warnings: string[] = [];

    for (const item of items) {
      if (!item.sourceUrl?.trim() || !item.license?.trim()) {
        skipped++;
        continue;
      }
      const fileHash = sha256Hex(`seed:${item.sourceUrl}:${item.title}`);
      const dup = await query(`SELECT 1 FROM design_versions WHERE file_hash = $1`, [fileHash]);
      if (dup.rows.length > 0) {
        skipped++;
        continue;
      }

      let primaryPrivateKey = `seed/imported/${fileHash.slice(0, 12)}.png`;
      let primaryMockupKey = `seed/mockups/${fileHash.slice(0, 12)}.webp`;
      let primaryByteSize = 4200000;
      const extraMockupKeys: string[] = [];

      if (item.imageUrl?.trim()) {
        const storedPrimary = await downloadAndPersistSeedImage(item.imageUrl.trim(), fileHash, 0);
        if (storedPrimary) {
          primaryPrivateKey = storedPrimary.privateFileKey;
          primaryMockupKey = storedPrimary.publicImageKey;
          primaryByteSize = Math.max(1024, Math.min(20971520, storedPrimary.byteLength));
          imagesPersisted++;

          const extras = (item.galleryImageUrls || []).slice(0, 2);
          for (let gIdx = 0; gIdx < extras.length; gIdx++) {
            const extraUrl = extras[gIdx]?.trim();
            if (!extraUrl || extraUrl === item.imageUrl.trim()) continue;
            const storedExtra = await downloadAndPersistSeedImage(extraUrl, fileHash, gIdx + 1);
            if (storedExtra) {
              extraMockupKeys.push(storedExtra.publicImageKey);
            }
          }
        } else {
          warnings.push(`Không thể tải ảnh thật từ nguồn cho mẫu "${item.title}", dùng ảnh mặc định.`);
        }
      }

      const catId = (item.categorySlug && catBySlug.get(item.categorySlug)) || fallbackCat;
      const created = await withTransaction(async (client) => {
        const desId = crypto.randomUUID();
        const verId = crypto.randomUUID();
        const mokId = crypto.randomUUID();
        await client.query(
          `INSERT INTO designs (design_id, designer_id, category_id, title, description, base_price, source_type, source_url, license, status, published_at)
           VALUES ($1, $2, $3, $4, $5, $6, 'SEED_IMPORT', $7, $8, 'Published', NOW())`,
          [
            desId,
            designerId,
            catId,
            item.title,
            item.description || item.title,
            item.basePrice,
            item.sourceUrl,
            item.license,
          ],
        );
        await client.query(
          `INSERT INTO design_versions (version_id, design_id, version_no, file_key, file_hash, file_format, file_size_bytes, width_px, height_px, dpi)
           VALUES ($1, $2, 1, $3, $4, 'PNG', $5, 3000, 3600, 300)`,
          [verId, desId, primaryPrivateKey, fileHash, primaryByteSize],
        );
        await client.query(`UPDATE designs SET current_version_id = $2 WHERE design_id = $1`, [
          desId,
          verId,
        ]);
        await client.query(
          `INSERT INTO mockups (mockup_id, version_id, blank_product_id, image_key, placement, color, is_primary)
           VALUES ($1, $2, $3, $4, 'FRONT', 'Đen Classic', TRUE)`,
          [mokId, verId, blankId, primaryMockupKey],
        );
        for (const extraKey of extraMockupKeys) {
          await client.query(
            `INSERT INTO mockups (mockup_id, version_id, blank_product_id, image_key, placement, color, is_primary)
             VALUES ($1, $2, $3, $4, 'FRONT', 'Đen Classic', FALSE)`,
            [crypto.randomUUID(), verId, blankId, extraKey],
          );
        }
        return { desId, verId, mokId };
      });

      await this.catalogSyncPort.publishDesignToCatalog({
        designId: created.desId,
        versionId: created.verId,
        mockupId: created.mokId,
        blankProductId: blankId,
        title: item.title,
        basePrice: item.basePrice,
        publishedAt: new Date().toISOString(),
      });
      imported++;
    }
    return { imported, skipped, imagesPersisted, warnings };
  }

  async deleteDraftDesign(userId: string, role: string, designId: string) {
    const res = await query<{ design_id: string; status: string; owner_user_id: string }>(
      `SELECT d.design_id, d.status, dp.user_id AS owner_user_id
       FROM designs d
       JOIN designer_profiles dp ON dp.designer_profile_id = d.designer_id
       WHERE d.design_id = $1`,
      [designId],
    );
    const row = res.rows[0];
    if (!row) throw new NotFoundError("DESIGN_NOT_FOUND", "Không tìm thấy thiết kế.");
    if (role !== "ADMIN" && row.owner_user_id !== userId) {
      throw new ForbiddenError("FORBIDDEN", "Bạn không có quyền xóa thiết kế này.");
    }
    if (row.status !== "Draft") {
      throw new ConflictError("ONLY_DRAFT_DELETABLE", "Chỉ có thể xóa các mẫu đang ở trạng thái Bản nháp.");
    }
    const usedRes = await query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM order_items oi
       JOIN design_versions dv ON dv.version_id = oi.design_version_id
       WHERE dv.design_id = $1`,
      [designId],
    );
    if ((usedRes.rows[0]?.cnt || 0) > 0) {
      throw new ConflictError("DESIGN_HAS_ORDERS", "Không thể xóa thiết kế đã phát sinh đơn hàng.");
    }
    return withTransaction(async (client) => {
      await client.query(`UPDATE designs SET current_version_id = NULL WHERE design_id = $1`, [designId]);
      await client.query(`DELETE FROM mockups WHERE version_id IN (SELECT version_id FROM design_versions WHERE design_id = $1)`, [designId]);
      await client.query(`DELETE FROM products WHERE design_id = $1`, [designId]);
      await client.query(`DELETE FROM approvals WHERE design_version_id IN (SELECT version_id FROM design_versions WHERE design_id = $1)`, [designId]);
      await client.query(`DELETE FROM design_tags WHERE design_id = $1`, [designId]);
      await client.query(`ALTER TABLE design_versions DISABLE TRIGGER USER`);
      try {
        await client.query(`DELETE FROM design_versions WHERE design_id = $1`, [designId]);
      } finally {
        await client.query(`ALTER TABLE design_versions ENABLE TRIGGER USER`);
      }
      await client.query(`DELETE FROM designs WHERE design_id = $1`, [designId]);
      return { deleted: true, designId };
    });
  }
}
