-- ============================================================================
-- TeeCraft – Phân hệ P1: Thư viện & Xuất bản mẫu thiết kế (Designer / Creative)
-- PostgreSQL Migration DDL (Đúng 8 bảng độc quyền P1 theo Biên bản 18/11/2026)
-- Lưu ý đồng bộ liên phân hệ (ĐÃ ĐỐI SOÁT 4 PHÂN HỆ):
--   1. Tham chiếu FK tới users(user_id) thuộc Identity / P2 (UUID).
--   2. Khóa chính designs(design_id), design_versions(version_id), mockups(mockup_id),
--      blank_products(blank_product_id) kiểu UUID khớp 100% FK từ:
--        • P2: products, product_variants, cart_items, order_items
--        • P3: approvals(design_version_id) trong p3_db_migration.sql
--   3. Quy ước source_type trên designs: 'DESIGNER_UPLOAD' (≡ ORIGINAL của Designer)
--      và 'SEED_IMPORT' (≡ SEED ~500 mẫu). Khách tự upload artwork ở cấp đơn hàng
--      thuộc tính năng mở rộng [PHASE 2] UC-C09 tại P2 order_items & P3 approvals.
--   4. P1 KHÔNG tạo/sở hữu products, product_variants (P2) hay approvals (P3).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Bảng designer_profiles (Hồ sơ Designer)
CREATE TABLE designer_profiles (
    designer_profile_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(user_id),
    display_name        VARCHAR(150) NOT NULL,
    bio                 TEXT,
    status              VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_designer_profiles_user_id UNIQUE (user_id),
    CONSTRAINT chk_designer_profiles_status CHECK (status IN ('ACTIVE', 'SUSPENDED'))
);

-- 2. Bảng categories (Danh mục mẫu thiết kế – hỗ trợ cây cha/con)
CREATE TABLE categories (
    category_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id           UUID REFERENCES categories(category_id),
    name                VARCHAR(100) NOT NULL,
    slug                VARCHAR(120) NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_categories_slug UNIQUE (slug)
);

CREATE INDEX idx_categories_parent ON categories (parent_id);

-- 3. Bảng tags (Từ khóa phân loại mẫu)
CREATE TABLE tags (
    tag_id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                VARCHAR(80) NOT NULL,
    slug                VARCHAR(100) NOT NULL,

    CONSTRAINT uq_tags_slug UNIQUE (slug)
);

-- 4. Bảng blank_products (Phôi áo chuẩn & thông số vùng in an toàn)
CREATE TABLE blank_products (
    blank_product_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                    VARCHAR(150) NOT NULL,
    brand                   VARCHAR(100) NOT NULL,
    base_color              VARCHAR(50) NOT NULL,
    available_colors_json   JSONB NOT NULL,
    print_area              VARCHAR(100) NOT NULL,
    print_area_spec_json    JSONB NOT NULL,
    base_cost               DECIMAL(12, 2) NOT NULL,
    status                  VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_blank_products_cost CHECK (base_cost >= 0),
    CONSTRAINT chk_blank_products_status CHECK (status IN ('ACTIVE', 'INACTIVE'))
);

CREATE INDEX idx_blank_products_status ON blank_products (status);

-- 5. Bảng designs (Mẫu thiết kế – sở hữu bởi P1 với đúng 6 trạng thái chuẩn)
CREATE TABLE designs (
    design_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    designer_id         UUID NOT NULL REFERENCES designer_profiles(designer_profile_id),
    category_id         UUID NOT NULL REFERENCES categories(category_id),
    current_version_id  UUID,
    title               VARCHAR(200) NOT NULL,
    description         TEXT NOT NULL,
    base_price          DECIMAL(12, 2) NOT NULL DEFAULT 0,
    source_type         VARCHAR(20) NOT NULL DEFAULT 'DESIGNER_UPLOAD',
    source_url          VARCHAR(500),
    license             VARCHAR(150) NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'Draft',
    published_at        TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_designs_base_price CHECK (base_price >= 0),
    CONSTRAINT chk_designs_source_type CHECK (source_type IN ('DESIGNER_UPLOAD', 'SEED_IMPORT')),
    CONSTRAINT chk_designs_status CHECK (
        status IN (
            'Draft', 'Submitted', 'UnderReview',
            'Published', 'Rejected', 'TakenDown'
        )
    )
);

CREATE INDEX idx_designs_status_category ON designs (status, category_id, created_at DESC);
CREATE INDEX idx_designs_designer_status ON designs (designer_id, status);

-- 6. Bảng design_tags (Quan hệ N-N giữa designs và tags)
CREATE TABLE design_tags (
    design_id           UUID NOT NULL REFERENCES designs(design_id) ON DELETE CASCADE,
    tag_id              UUID NOT NULL REFERENCES tags(tag_id) ON DELETE CASCADE,

    CONSTRAINT pk_design_tags PRIMARY KEY (design_id, tag_id)
);

CREATE INDEX idx_design_tags_tag ON design_tags (tag_id);

-- 7. Bảng design_versions (Phiên bản file thiết kế gốc – Bất biến theo NFR-07)
CREATE TABLE design_versions (
    version_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    design_id           UUID NOT NULL REFERENCES designs(design_id),
    version_no          INTEGER NOT NULL,
    file_key            VARCHAR(500) NOT NULL,
    file_hash           VARCHAR(64) NOT NULL,
    file_format         VARCHAR(10) NOT NULL,
    file_size_bytes     BIGINT NOT NULL,
    width_px            INTEGER NOT NULL,
    height_px           INTEGER NOT NULL,
    dpi                 INTEGER NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_design_versions_design_ver UNIQUE (design_id, version_no),
    CONSTRAINT uq_design_versions_file_hash UNIQUE (file_hash),
    CONSTRAINT chk_dv_version_no CHECK (version_no >= 1),
    CONSTRAINT chk_dv_file_format CHECK (file_format IN ('PNG', 'SVG')),
    CONSTRAINT chk_dv_file_size CHECK (file_size_bytes > 0 AND file_size_bytes <= 20971520),
    CONSTRAINT chk_dv_dimensions CHECK (
        file_format = 'SVG' OR (width_px >= 2400 AND height_px >= 2400 AND dpi >= 300)
    )
);

CREATE INDEX idx_design_versions_design ON design_versions (design_id, version_no DESC);

-- Liên kết FK vòng từ designs.current_version_id sau khi tạo design_versions
ALTER TABLE designs
    ADD CONSTRAINT fk_designs_current_version
    FOREIGN KEY (current_version_id) REFERENCES design_versions(version_id);

-- 8. Bảng mockups (Cấu hình Mockup Convert trên phôi áo – dùng chung cho P2 read-only)
CREATE TABLE mockups (
    mockup_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    version_id          UUID NOT NULL REFERENCES design_versions(version_id),
    blank_product_id    UUID NOT NULL REFERENCES blank_products(blank_product_id),
    image_key           VARCHAR(500) NOT NULL,
    placement           VARCHAR(10) NOT NULL,
    color               VARCHAR(50) NOT NULL,
    scale               DECIMAL(5, 2) NOT NULL DEFAULT 1.00,
    offset_x            DECIMAL(6, 2) NOT NULL DEFAULT 0.00,
    offset_y            DECIMAL(6, 2) NOT NULL DEFAULT 0.00,
    rotation_deg        DECIMAL(6, 2) NOT NULL DEFAULT 0.00,
    is_primary          BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_mockups_placement CHECK (placement IN ('FRONT', 'BACK')),
    CONSTRAINT chk_mockups_scale CHECK (scale > 0 AND scale <= 3.00)
);

CREATE INDEX idx_mockups_version ON mockups (version_id, is_primary DESC);

-- ============================================================================
-- Trigger bảo vệ tính bất biến của DesignVersion (NFR-07)
-- Cấm UPDATE file_key / file_hash / version_no hoặc DELETE phiên bản đã lưu.
-- ============================================================================
CREATE OR REPLACE FUNCTION prevent_design_version_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Table design_versions is immutable (NFR-07): create a new version_no instead of modifying/deleting.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_design_versions_immutable
    BEFORE UPDATE OR DELETE ON design_versions
    FOR EACH ROW EXECUTE FUNCTION prevent_design_version_mutation();
