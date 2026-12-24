-- ============================================================================
-- TEECRAFT E-COMMERCE POD SYSTEM — UNIFIED MASTER POSTGRESQL DDL (35 TABLES)
-- Đồ án Thiết kế Hệ thống TMĐT (EC312 – Nhóm 3)
-- Kiến trúc: Layered Architecture + Modular Monolith (Build từ đầu)
--
-- TỔNG HỢP ĐÚNG 35 BẢNG (100% UUID PK/FK, 3NF, CHỐNG LỖI FK THEO THỨ TỰ 5 CỤM):
--   Cụm 1 – Shared Identity & RBAC (3 bảng – P2 sở hữu): roles, users, addresses
--   Cụm 2 – P1 Designer & Catalog (8 bảng): designer_profiles, categories, tags,
--           blank_products, designs, design_tags, design_versions, mockups
--   Cụm 3 – P2 Storefront, Order & Payment (7 bảng): products, product_variants,
--           carts, cart_items, orders, order_items, payments
--   Cụm 4 – P3 Moderation & Fulfillment (7 bảng): approvals, approval_logs,
--           partners, production_orders, production_items,
--           production_status_history, webhook_logs
--   Cụm 5 – P4 Logistics, After-sales & Financial Ledger (10 bảng): shipments,
--           tracking_history, tracking_requests, return_requests, return_evidences,
--           refunds, notifications, financial_ledger_entries,
--           designer_payouts, partner_settlements
--
-- BẢO TOÀN BẤT BIẾN & APPEND-ONLY (NFR-07):
--   • design_versions: bất biến (Trigger chặn UPDATE/DELETE)
--   • 6 bảng log & sổ cái append-only (>= 5 năm): approval_logs,
--     production_status_history, webhook_logs, tracking_history,
--     notifications, financial_ledger_entries
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- CỤM 1: SHARED IDENTITY & RBAC (3 BẢNG — PHÂN HỆ P2 SỞ HỮU)
-- ============================================================================

-- 1. roles
CREATE TABLE roles (
    role_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code                VARCHAR(30) NOT NULL,
    name                VARCHAR(100) NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_roles_code UNIQUE (code),
    CONSTRAINT chk_roles_code CHECK (
        code IN ('CUSTOMER', 'DESIGNER', 'REVIEWER', 'OPS', 'ADMIN')
    )
);

-- 2. users
CREATE TABLE users (
    user_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id             UUID NOT NULL REFERENCES roles(role_id),
    email               VARCHAR(255) NOT NULL,
    phone               VARCHAR(20),
    full_name           VARCHAR(150) NOT NULL,
    password_hash       VARCHAR(255) NOT NULL,
    consent_nd13_at     TIMESTAMPTZ NOT NULL,
    email_verified_at   TIMESTAMPTZ,
    status              VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_users_email UNIQUE (email),
    CONSTRAINT chk_users_status CHECK (status IN ('ACTIVE', 'LOCKED', 'INACTIVE'))
);

CREATE INDEX idx_users_role_status ON users (role_id, status);

-- 3. addresses
CREATE TABLE addresses (
    address_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(user_id),
    recipient_name      VARCHAR(150) NOT NULL,
    phone               VARCHAR(20) NOT NULL,
    street_address      VARCHAR(255) NOT NULL,
    ward                VARCHAR(100) NOT NULL,
    district            VARCHAR(100) NOT NULL,
    province            VARCHAR(100) NOT NULL,
    is_default          BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_addresses_user_detail UNIQUE (user_id, recipient_name, phone, street_address, province)
);

CREATE INDEX idx_addresses_user_default ON addresses (user_id, is_default DESC);

-- ============================================================================
-- CỤM 2: PHÂN HỆ P1 — DESIGNER & CREATIVE CATALOG (8 BẢNG)
-- ============================================================================

-- 4. designer_profiles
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

-- 5. categories
CREATE TABLE categories (
    category_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id           UUID REFERENCES categories(category_id),
    name                VARCHAR(100) NOT NULL,
    slug                VARCHAR(120) NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_categories_slug UNIQUE (slug)
);

CREATE INDEX idx_categories_parent ON categories (parent_id);

-- 6. tags
CREATE TABLE tags (
    tag_id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                VARCHAR(80) NOT NULL,
    slug                VARCHAR(100) NOT NULL,

    CONSTRAINT uq_tags_slug UNIQUE (slug)
);

-- 7. blank_products
CREATE TABLE blank_products (
    blank_product_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                    VARCHAR(150) NOT NULL,
    brand                   VARCHAR(100) NOT NULL,
    base_color              VARCHAR(50) NOT NULL,
    available_colors_json   JSONB NOT NULL,
    print_area              VARCHAR(100) NOT NULL,
    print_area_spec_json    JSONB NOT NULL,
    base_cost               NUMERIC(12, 2) NOT NULL,
    garment_key             VARCHAR(40) NOT NULL DEFAULT 'crew-tee',
    category                VARCHAR(60) NOT NULL DEFAULT 'Áo thun',
    default_fabric          VARCHAR(40) NOT NULL DEFAULT 'compact-250',
    retail_price_delta      NUMERIC(12, 2) NOT NULL DEFAULT 0,
    status                  VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_blank_products_cost CHECK (base_cost >= 0),
    CONSTRAINT chk_blank_products_status CHECK (status IN ('ACTIVE', 'INACTIVE'))
);

CREATE INDEX idx_blank_products_status ON blank_products (status);

-- 8. designs
CREATE TABLE designs (
    design_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    designer_id         UUID NOT NULL REFERENCES designer_profiles(designer_profile_id),
    category_id         UUID NOT NULL REFERENCES categories(category_id),
    current_version_id  UUID,
    title               VARCHAR(200) NOT NULL,
    description         TEXT NOT NULL,
    base_price          NUMERIC(12, 2) NOT NULL DEFAULT 0,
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
        status IN ('Draft', 'Submitted', 'UnderReview', 'Published', 'Rejected', 'TakenDown')
    )
);

CREATE INDEX idx_designs_status_category ON designs (status, category_id, created_at DESC);
CREATE INDEX idx_designs_designer_status ON designs (designer_id, status);

-- 9. design_tags
CREATE TABLE design_tags (
    design_id           UUID NOT NULL REFERENCES designs(design_id) ON DELETE CASCADE,
    tag_id              UUID NOT NULL REFERENCES tags(tag_id) ON DELETE CASCADE,

    CONSTRAINT pk_design_tags PRIMARY KEY (design_id, tag_id)
);

CREATE INDEX idx_design_tags_tag ON design_tags (tag_id);

-- 10. design_versions (Immutable NFR-07)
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

ALTER TABLE designs
    ADD CONSTRAINT fk_designs_current_version
    FOREIGN KEY (current_version_id) REFERENCES design_versions(version_id);

-- 11. mockups
CREATE TABLE mockups (
    mockup_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    version_id          UUID NOT NULL REFERENCES design_versions(version_id),
    blank_product_id    UUID NOT NULL REFERENCES blank_products(blank_product_id),
    image_key           VARCHAR(500) NOT NULL,
    placement           VARCHAR(10) NOT NULL,
    color               VARCHAR(50) NOT NULL,
    scale               NUMERIC(5, 2) NOT NULL DEFAULT 1.00,
    offset_x            NUMERIC(6, 2) NOT NULL DEFAULT 0.00,
    offset_y            NUMERIC(6, 2) NOT NULL DEFAULT 0.00,
    rotation_deg        NUMERIC(6, 2) NOT NULL DEFAULT 0.00,
    is_primary          BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_mockups_placement CHECK (placement IN ('FRONT', 'BACK')),
    CONSTRAINT chk_mockups_scale CHECK (scale > 0 AND scale <= 3.00)
);

CREATE INDEX idx_mockups_version ON mockups (version_id, is_primary DESC);

-- ============================================================================
-- CỤM 3: PHÂN HỆ P2 — STOREFRONT, ORDER & PAYMENT (7 BẢNG CÒN LẠI)
-- ============================================================================

-- 12. products
CREATE TABLE products (
    product_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    design_id           UUID NOT NULL REFERENCES designs(design_id),
    design_version_id   UUID NOT NULL REFERENCES design_versions(version_id),
    mockup_id           UUID NOT NULL REFERENCES mockups(mockup_id),
    blank_product_id    UUID NOT NULL REFERENCES blank_products(blank_product_id),
    title               VARCHAR(200) NOT NULL,
    base_price          NUMERIC(12, 2) NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'Published',
    published_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_products_design_id UNIQUE (design_id),
    CONSTRAINT chk_products_price CHECK (base_price > 0),
    CONSTRAINT chk_products_status CHECK (status IN ('Published', 'TakenDown', 'Inactive'))
);

CREATE INDEX idx_products_status_published ON products (status, published_at DESC);

-- 13. product_variants
CREATE TABLE product_variants (
    variant_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id          UUID NOT NULL REFERENCES products(product_id),
    blank_product_id    UUID NOT NULL REFERENCES blank_products(blank_product_id),
    sku                 VARCHAR(100) NOT NULL,
    size                VARCHAR(20) NOT NULL,
    color               VARCHAR(50) NOT NULL,
    price_delta         NUMERIC(12, 2) NOT NULL DEFAULT 0,
    stock               INTEGER NOT NULL DEFAULT 100,
    is_available        BOOLEAN NOT NULL DEFAULT TRUE,

    CONSTRAINT uq_product_variants_sku UNIQUE (sku),
    CONSTRAINT uq_product_variants_combo UNIQUE (product_id, size, color),
    CONSTRAINT chk_pv_stock CHECK (stock >= 0)
);

CREATE INDEX idx_pv_product_available ON product_variants (product_id, is_available);

-- 14. carts
CREATE TABLE carts (
    cart_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(user_id),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_carts_user_id UNIQUE (user_id)
);

-- 15. cart_items
CREATE TABLE cart_items (
    cart_item_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cart_id             UUID NOT NULL REFERENCES carts(cart_id) ON DELETE CASCADE,
    product_id          UUID NOT NULL REFERENCES products(product_id),
    variant_id          UUID NOT NULL REFERENCES product_variants(variant_id),
    design_version_id   UUID NOT NULL REFERENCES design_versions(version_id),
    garment_key         VARCHAR(40) NOT NULL DEFAULT 'crew-tee',
    fabric_key          VARCHAR(40) NOT NULL DEFAULT 'compact-250',
    gender_fit          VARCHAR(20) NOT NULL DEFAULT 'Unisex',
    print_side          VARCHAR(20) NOT NULL DEFAULT 'Mặt trước',
    blank_style         VARCHAR(200) NOT NULL DEFAULT 'Áo thun Cổ tròn (Unisex) · Cotton Compact 250gsm',
    quantity            INTEGER NOT NULL DEFAULT 1,
    added_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_cart_items_option_combo UNIQUE (cart_id, variant_id, garment_key, fabric_key, gender_fit, print_side),
    CONSTRAINT chk_cart_items_qty CHECK (quantity BETWEEN 1 AND 99)
);

-- 16. orders
CREATE TABLE orders (
    order_id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_code                  VARCHAR(32) NOT NULL,
    user_id                     UUID NOT NULL REFERENCES users(user_id),
    shipping_address_ref        VARCHAR(120) NOT NULL,
    shipping_address_snapshot   JSONB NOT NULL,
    policy_version              VARCHAR(30) NOT NULL,
    policy_accepted_at          TIMESTAMPTZ NOT NULL,
    subtotal                    NUMERIC(12, 2) NOT NULL,
    shipping_fee                NUMERIC(12, 2) NOT NULL DEFAULT 0,
    total_amount                NUMERIC(12, 2) NOT NULL,
    status                      VARCHAR(30) NOT NULL DEFAULT 'Created',
    approval_actor              VARCHAR(30),
    created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_orders_order_code UNIQUE (order_code),
    CONSTRAINT chk_orders_amounts CHECK (subtotal >= 0 AND shipping_fee >= 0 AND total_amount > 0),
    CONSTRAINT chk_orders_status CHECK (
        status IN (
            'Created', 'PendingPayment', 'PendingApproval', 'Approved', 'Rejected',
            'InProduction', 'Packed', 'Shipping', 'Completed', 'Canceled', 'Refunded'
        )
    )
);

CREATE INDEX idx_orders_status_created ON orders (status, created_at DESC);
CREATE INDEX idx_orders_user_created ON orders (user_id, created_at DESC);

-- 17. order_items
CREATE TABLE order_items (
    order_item_id       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID NOT NULL REFERENCES orders(order_id),
    variant_id          UUID REFERENCES product_variants(variant_id),
    design_version_id   UUID REFERENCES design_versions(version_id),
    mockup_id           UUID REFERENCES mockups(mockup_id),
    title_snapshot      VARCHAR(200) NOT NULL,
    sku_snapshot        VARCHAR(100) NOT NULL,
    size_snapshot       VARCHAR(20) NOT NULL,
    color_snapshot      VARCHAR(50) NOT NULL,
    garment_key         VARCHAR(40) NOT NULL DEFAULT 'crew-tee',
    fabric_key          VARCHAR(40) NOT NULL DEFAULT 'compact-250',
    gender_fit          VARCHAR(20) NOT NULL DEFAULT 'Unisex',
    print_side          VARCHAR(20) NOT NULL DEFAULT 'Mặt trước',
    blank_style_snapshot VARCHAR(200) NOT NULL DEFAULT 'Áo thun Cổ tròn (Unisex) · Cotton Compact 250gsm',
    unit_price          NUMERIC(12, 2) NOT NULL,
    quantity            INTEGER NOT NULL,
    item_source         VARCHAR(30) NOT NULL DEFAULT 'PUBLISHED_CATALOG',
    custom_file_key     TEXT,

    CONSTRAINT chk_order_items_price CHECK (unit_price > 0),
    CONSTRAINT chk_order_items_qty CHECK (quantity >= 1),
    CONSTRAINT chk_order_items_source CHECK (
        item_source IN ('PUBLISHED_CATALOG', 'CUSTOMER_UPLOAD_PHASE2')
    ),
    CONSTRAINT chk_order_items_source_ref CHECK (
        (item_source = 'PUBLISHED_CATALOG' AND design_version_id IS NOT NULL)
        OR
        (item_source = 'CUSTOMER_UPLOAD_PHASE2' AND custom_file_key IS NOT NULL)
    )
);

CREATE INDEX idx_order_items_order_id ON order_items (order_id);

-- 18. payments
CREATE TABLE payments (
    payment_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID NOT NULL REFERENCES orders(order_id),
    gateway             VARCHAR(20) NOT NULL DEFAULT 'VNPAY',
    gateway_txn_id      VARCHAR(120),
    idempotency_key     VARCHAR(120) NOT NULL,
    amount              NUMERIC(12, 2) NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'Pending',
    raw_ipn_payload     JSONB,
    paid_at             TIMESTAMPTZ,
    refunded_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_payments_gateway_txn_id UNIQUE (gateway_txn_id),
    CONSTRAINT uq_payments_idempotency_key UNIQUE (idempotency_key),
    CONSTRAINT chk_payments_gateway CHECK (gateway IN ('VNPAY', 'MOMO', 'VIETQR', 'COD', 'MOCK_SANDBOX')),
    CONSTRAINT chk_payments_amount CHECK (amount > 0),
    CONSTRAINT chk_payments_status CHECK (
        status IN ('Pending', 'Success', 'Failed', 'Timeout', 'Refunded')
    )
);

CREATE INDEX idx_payments_order_status ON payments (order_id, status);

-- ============================================================================
-- CỤM 4: PHÂN HỆ P3 — IP MODERATION & FULFILLMENT OPERATIONS (7 BẢNG)
-- ============================================================================

-- 19. approvals
CREATE TABLE approvals (
    approval_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    target_type         VARCHAR(30) NOT NULL,
    design_version_id   UUID REFERENCES design_versions(version_id),
    order_id            UUID REFERENCES orders(order_id),
    reviewer_id         UUID REFERENCES users(user_id),
    status              VARCHAR(20) NOT NULL DEFAULT 'Pending',
    checklist_json      JSONB,
    reason_code         VARCHAR(50),
    reason_detail       TEXT,
    reviewed_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_approvals_target_type CHECK (target_type IN ('DESIGN_VERSION', 'ORDER')),
    CONSTRAINT chk_approvals_status CHECK (status IN ('Pending', 'Approved', 'Rejected')),
    CONSTRAINT chk_approvals_target_ref CHECK (
        (target_type = 'DESIGN_VERSION' AND design_version_id IS NOT NULL)
        OR
        (target_type = 'ORDER' AND order_id IS NOT NULL)
    ),
    CONSTRAINT chk_approvals_reject_reason CHECK (status <> 'Rejected' OR reason_code IS NOT NULL)
);

CREATE INDEX idx_approvals_status_created ON approvals (status, created_at);
CREATE INDEX idx_approvals_design_version ON approvals (design_version_id);
CREATE INDEX idx_approvals_order ON approvals (order_id);

-- 20. approval_logs (Append-Only >= 5 năm)
CREATE TABLE approval_logs (
    approval_log_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    approval_id         UUID NOT NULL REFERENCES approvals(approval_id),
    actor_id            UUID NOT NULL REFERENCES users(user_id),
    actor_role          VARCHAR(30) NOT NULL,
    action              VARCHAR(30) NOT NULL,
    from_status         VARCHAR(20),
    to_status           VARCHAR(20) NOT NULL,
    evidence_url        TEXT,
    note                TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_approval_logs_action CHECK (
        action IN ('SUBMITTED', 'APPROVED', 'REJECTED', 'RESUBMITTED', 'TAKEDOWN')
    )
);

CREATE INDEX idx_approval_logs_approval_created ON approval_logs (approval_id, created_at ASC);

-- 21. partners
CREATE TABLE partners (
    partner_id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                                VARCHAR(150) NOT NULL,
    code                                VARCHAR(50) NOT NULL,
    api_base_url                        TEXT NOT NULL,
    create_order_path                   VARCHAR(255) NOT NULL,
    revoke_path                         VARCHAR(255) NOT NULL,
    status_lookup_path                  VARCHAR(255),
    outbound_credential_encrypted       TEXT NOT NULL,
    inbound_webhook_secret_encrypted    TEXT NOT NULL,
    priority                            INTEGER NOT NULL DEFAULT 1,
    status                              VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    created_at                          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_partners_code UNIQUE (code),
    CONSTRAINT chk_partners_status CHECK (status IN ('ACTIVE', 'INACTIVE')),
    CONSTRAINT chk_partners_priority CHECK (priority >= 1)
);

CREATE INDEX idx_partners_status_priority ON partners (status, priority ASC);

-- 22. production_orders
CREATE TABLE production_orders (
    production_order_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID NOT NULL REFERENCES orders(order_id),
    return_request_id   UUID,
    is_reprint          BOOLEAN NOT NULL DEFAULT FALSE,
    partner_id          UUID NOT NULL REFERENCES partners(partner_id),
    partner_order_id    VARCHAR(100),
    status              VARCHAR(30) NOT NULL DEFAULT 'Pending',
    retry_count         INTEGER NOT NULL DEFAULT 0,
    next_retry_at       TIMESTAMPTZ,
    last_error          TEXT,
    packed_at           TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_po_status CHECK (
        status IN (
            'Pending', 'Sending', 'Acknowledged', 'Retrying',
            'FailedFinal', 'InProduction', 'Packed', 'Revoked'
        )
    ),
    CONSTRAINT chk_po_retry_count CHECK (retry_count BETWEEN 0 AND 3)
);

CREATE UNIQUE INDEX uq_production_orders_initial_order
    ON production_orders (order_id) WHERE return_request_id IS NULL;
CREATE UNIQUE INDEX uq_production_orders_reprint_return
    ON production_orders (return_request_id) WHERE return_request_id IS NOT NULL;

CREATE INDEX idx_po_status_next_retry ON production_orders (status, next_retry_at);
CREATE INDEX idx_po_partner_order_id ON production_orders (partner_id, partner_order_id);

-- 23. production_items
CREATE TABLE production_items (
    production_item_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    production_order_id UUID NOT NULL REFERENCES production_orders(production_order_id),
    order_item_id       UUID NOT NULL REFERENCES order_items(order_item_id),
    partner_sku         VARCHAR(100) NOT NULL,
    print_area          VARCHAR(30) NOT NULL,
    print_file_key      TEXT NOT NULL,
    size                VARCHAR(20) NOT NULL,
    color               VARCHAR(50) NOT NULL,
    quantity            INTEGER NOT NULL,

    CONSTRAINT chk_production_items_qty CHECK (quantity >= 1)
);

CREATE INDEX idx_production_items_po_id ON production_items (production_order_id);

-- 24. production_status_history (Append-Only >= 5 năm)
CREATE TABLE production_status_history (
    history_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    production_order_id UUID NOT NULL REFERENCES production_orders(production_order_id),
    from_status         VARCHAR(30),
    to_status           VARCHAR(30) NOT NULL,
    source              VARCHAR(20) NOT NULL,
    note                TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_prod_history_to_status CHECK (
        to_status IN (
            'Pending', 'Sending', 'Acknowledged', 'Retrying',
            'FailedFinal', 'InProduction', 'Packed', 'Revoked'
        )
    ),
    CONSTRAINT chk_prod_history_source CHECK (source IN ('SYSTEM', 'CALLBACK', 'OPS'))
);

CREATE INDEX idx_prod_history_po_created ON production_status_history (production_order_id, created_at ASC);

-- 25. webhook_logs (Append-Only >= 5 năm)
CREATE TABLE webhook_logs (
    webhook_log_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    production_order_id UUID REFERENCES production_orders(production_order_id),
    partner_id          UUID REFERENCES partners(partner_id),
    direction           VARCHAR(15) NOT NULL,
    event_type          VARCHAR(60) NOT NULL,
    event_id            VARCHAR(120),
    idempotency_key     VARCHAR(120),
    request_payload     JSONB NOT NULL,
    response_payload    JSONB,
    http_status         INTEGER,
    attempt_no          INTEGER NOT NULL DEFAULT 1,
    status              VARCHAR(20) NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_webhook_logs_direction CHECK (direction IN ('OUTBOUND', 'INBOUND')),
    CONSTRAINT chk_webhook_logs_status CHECK (status IN ('Pending', 'Success', 'Failed', 'PendingRetry')),
    CONSTRAINT chk_webhook_logs_attempt_no CHECK (attempt_no >= 1)
);

CREATE UNIQUE INDEX uq_webhook_logs_inbound_event_id
    ON webhook_logs (event_id)
    WHERE direction = 'INBOUND' AND event_id IS NOT NULL;

CREATE INDEX idx_webhook_logs_po_created ON webhook_logs (production_order_id, created_at DESC);
CREATE INDEX idx_webhook_logs_status_dir ON webhook_logs (direction, status, created_at DESC);
CREATE INDEX idx_webhook_logs_partner ON webhook_logs (partner_id, created_at DESC);

-- ============================================================================
-- ============================================================================
-- CỤM 5: PHÂN HỆ P4 — LOGISTICS, OTP TRACKING, AFTER-SALES & LEDGER (10 BẢNG)
-- ============================================================================

-- 26. shipments (Vận đơn 3PL & Kiểm soát giao thất bại tối đa 3 lần)
CREATE TABLE shipments (
    shipment_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID NOT NULL REFERENCES orders(order_id),
    production_order_id UUID NOT NULL REFERENCES production_orders(production_order_id),
    carrier_code        VARCHAR(30) NOT NULL DEFAULT 'MOCK_3PL',
    tracking_number     VARCHAR(100) NOT NULL,
    tracking_url        TEXT,
    status              VARCHAR(30) NOT NULL DEFAULT 'Created',
    failed_attempts     INTEGER NOT NULL DEFAULT 0,
    last_fail_reason    TEXT,
    next_retry_at       TIMESTAMPTZ,
    insured_value       NUMERIC(12, 2) NOT NULL DEFAULT 0,
    reship_fee          NUMERIC(12, 2) NOT NULL DEFAULT 0,
    shipped_at          TIMESTAMPTZ,
    delivered_at        TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_shipments_production_order UNIQUE (production_order_id),
    CONSTRAINT uq_shipments_tracking_number UNIQUE (tracking_number),
    CONSTRAINT chk_shipments_carrier CHECK (carrier_code IN ('MOCK_3PL', 'GHN', 'GHTK')),
    CONSTRAINT chk_shipments_status CHECK (
        status IN ('Created', 'PickedUp', 'InTransit', 'Delivered', 'DeliveryFailed')
    ),
    CONSTRAINT chk_shipments_failed_attempts CHECK (failed_attempts BETWEEN 0 AND 3),
    CONSTRAINT chk_shipments_insured_value CHECK (insured_value >= 0),
    CONSTRAINT chk_shipments_reship_fee CHECK (reship_fee >= 0)
);

CREATE INDEX idx_shipments_status_retry ON shipments (status, next_retry_at);
CREATE INDEX idx_shipments_delivered_at ON shipments (delivered_at);

-- 27. tracking_history (Lịch sử hành trình 3PL – Append-Only & Idempotent NFR-P4-01)
CREATE TABLE tracking_history (
    tracking_history_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shipment_id         UUID NOT NULL REFERENCES shipments(shipment_id),
    from_status         VARCHAR(30),
    to_status           VARCHAR(30) NOT NULL,
    source              VARCHAR(20) NOT NULL,
    event_id            VARCHAR(120),
    location            VARCHAR(200),
    description         TEXT,
    raw_payload         JSONB,
    occurred_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_thist_to_status CHECK (
        to_status IN ('Created', 'PickedUp', 'InTransit', 'Delivered', 'DeliveryFailed')
    ),
    CONSTRAINT chk_thist_source CHECK (source IN ('3PL_WEBHOOK', 'SYSTEM', 'OPS'))
);

-- Partial Unique Index chống trùng callback 3PL (NFR-P4-01)
CREATE UNIQUE INDEX uq_tracking_history_event_id
    ON tracking_history (event_id)
    WHERE event_id IS NOT NULL;

CREATE INDEX idx_thist_shipment_occurred ON tracking_history (shipment_id, occurred_at ASC);

-- 28. tracking_requests (Yêu cầu xác thực OTP tra cứu đơn – NFR-05)
CREATE TABLE tracking_requests (
    tracking_request_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID NOT NULL REFERENCES orders(order_id),
    email               VARCHAR(255) NOT NULL,
    otp_hash            VARCHAR(255) NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'OTPSent',
    resend_count        INTEGER NOT NULL DEFAULT 0,
    last_sent_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at          TIMESTAMPTZ NOT NULL,
    failed_attempts     INTEGER NOT NULL DEFAULT 0,
    locked_until        TIMESTAMPTZ,
    verified_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_treq_status CHECK (status IN ('OTPSent', 'Verified', 'Locked')),
    CONSTRAINT chk_treq_failed CHECK (failed_attempts BETWEEN 0 AND 5),
    CONSTRAINT chk_treq_resend CHECK (resend_count >= 0)
);

CREATE INDEX idx_treq_order_email_created ON tracking_requests (order_id, email, created_at DESC);
CREATE INDEX idx_treq_locked_until ON tracking_requests (locked_until);

-- 29. return_requests (Yêu cầu đổi/trả hàng POD – Chính sách 2.5 & Fault Party)
CREATE TABLE return_requests (
    return_request_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID NOT NULL REFERENCES orders(order_id),
    order_item_id       UUID REFERENCES order_items(order_item_id),
    customer_id         UUID NOT NULL REFERENCES users(user_id),
    reviewer_id         UUID REFERENCES users(user_id),
    reason_code         VARCHAR(50) NOT NULL,
    reason_detail       TEXT NOT NULL,
    resolution_type     VARCHAR(20) NOT NULL DEFAULT 'REFUND',
    fault_party         VARCHAR(30),
    status              VARCHAR(20) NOT NULL DEFAULT 'Submitted',
    reject_reason       TEXT,
    reviewed_at         TIMESTAMPTZ,
    closed_at           TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_ret_reason_code CHECK (
        reason_code IN (
            'PRINT_DEFECT', 'WRONG_ITEM_SIZE_COLOR', 'FABRIC_DAMAGE',
            'COPYRIGHT_TAKEDOWN', 'BUYER_REMORSE', 'WRONG_SIZE_BY_CUSTOMER'
        )
    ),
    CONSTRAINT chk_ret_resolution CHECK (resolution_type IN ('REFUND', 'REPRINT')),
    CONSTRAINT chk_ret_fault_party CHECK (
        fault_party IS NULL OR fault_party IN ('FACTORY', 'CARRIER', 'DESIGNER_TEECRAFT', 'CUSTOMER')
    ),
    CONSTRAINT chk_ret_status CHECK (
        status IN ('Submitted', 'UnderReview', 'Approved', 'Rejected', 'RefundPending', 'Refunded', 'Closed')
    ),
    CONSTRAINT chk_ret_reject_reason CHECK (
        status <> 'Rejected' OR reject_reason IS NOT NULL
    )
);

CREATE INDEX idx_ret_status_created ON return_requests (status, created_at DESC);
CREATE INDEX idx_ret_order_id ON return_requests (order_id);
CREATE INDEX idx_ret_fault_party ON return_requests (fault_party);

-- 30. return_evidences (Ảnh/Video bằng chứng bắt buộc từ khách – MinIO Private Bucket)
CREATE TABLE return_evidences (
    evidence_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    return_request_id   UUID NOT NULL REFERENCES return_requests(return_request_id),
    file_key            TEXT NOT NULL,
    media_type          VARCHAR(20) NOT NULL,
    mime_type           VARCHAR(80) NOT NULL,
    file_size_bytes     BIGINT NOT NULL,
    caption             VARCHAR(255),
    uploaded_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_evid_media_type CHECK (media_type IN ('IMAGE', 'VIDEO')),
    CONSTRAINT chk_evid_size CHECK (file_size_bytes > 0 AND file_size_bytes <= 20971520)
);

CREATE INDEX idx_evid_return_req ON return_evidences (return_request_id);

-- 31. refunds (Giao dịch hoàn tiền idempotent qua P2 Payment Service / VNPay Refund v2.1.0)
-- Cho phép return_request_id NULL khi hoàn tiền do Hủy đơn trước in (ORDER_CANCEL) hoặc P3 Reject (ORDER_REJECTED)
CREATE TABLE refunds (
    refund_id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    return_request_id       UUID REFERENCES return_requests(return_request_id),
    order_id                UUID NOT NULL REFERENCES orders(order_id),
    payment_id              UUID NOT NULL REFERENCES payments(payment_id),
    refund_source           VARCHAR(30) NOT NULL DEFAULT 'RETURN_REQUEST',
    gateway                 VARCHAR(20) NOT NULL DEFAULT 'VNPAY',
    idempotency_key         VARCHAR(120) NOT NULL,
    refund_type             VARCHAR(20) NOT NULL DEFAULT 'FULL',
    amount                  NUMERIC(12, 2) NOT NULL,
    status                  VARCHAR(20) NOT NULL DEFAULT 'Processing',
    gateway_refund_txn_id   VARCHAR(120),
    gateway_response        JSONB,
    failure_reason          TEXT,
    retry_count             INTEGER NOT NULL DEFAULT 0,
    processed_by            UUID REFERENCES users(user_id),
    completed_at            TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_refunds_idempotency_key UNIQUE (idempotency_key),
    CONSTRAINT chk_refunds_source CHECK (
        refund_source IN ('RETURN_REQUEST', 'ORDER_CANCEL', 'ORDER_REJECTED', 'COPYRIGHT_TAKEDOWN')
    ),
    CONSTRAINT chk_refunds_source_ret CHECK (
        refund_source <> 'RETURN_REQUEST' OR return_request_id IS NOT NULL
    ),
    CONSTRAINT chk_refunds_gateway CHECK (gateway IN ('VNPAY', 'MOMO', 'VIETQR', 'COD')),
    CONSTRAINT chk_refunds_type CHECK (refund_type IN ('FULL', 'PARTIAL')),
    CONSTRAINT chk_refunds_amount CHECK (amount > 0),
    CONSTRAINT chk_refunds_status CHECK (status IN ('Processing', 'Succeeded', 'Failed')),
    CONSTRAINT chk_refunds_retry CHECK (retry_count >= 0)
);

-- 1 ReturnRequest chỉ sinh tối đa 1 lệnh Refund khi return_request_id NOT NULL
CREATE UNIQUE INDEX uq_refunds_return_req
    ON refunds (return_request_id)
    WHERE return_request_id IS NOT NULL;

CREATE INDEX idx_refunds_order_status ON refunds (order_id, status);

-- 32. notifications (Nhật ký thông báo hậu mãi – Append-Only >= 5 năm & Che PII NĐ 13/2023)
CREATE TABLE notifications (
    notification_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID REFERENCES orders(order_id),
    recipient_id        UUID REFERENCES users(user_id),
    channel             VARCHAR(20) NOT NULL,
    template_code       VARCHAR(60) NOT NULL,
    recipient_masked    VARCHAR(255) NOT NULL,
    payload_summary     JSONB NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'Queued',
    error_message       TEXT,
    sent_at             TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_notif_channel CHECK (channel IN ('EMAIL', 'ZNS', 'IN_APP')),
    CONSTRAINT chk_notif_status CHECK (status IN ('Queued', 'Sent', 'Failed'))
);

CREATE INDEX idx_notif_order_created ON notifications (order_id, created_at DESC);
CREATE INDEX idx_notif_template_status ON notifications (template_code, status);

-- 33. financial_ledger_entries (Sổ cái Dòng tiền 4 bên – Append-Only NFR-P4-03 & Escrow T+7)
CREATE TABLE financial_ledger_entries (
    ledger_entry_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID NOT NULL REFERENCES orders(order_id),
    return_request_id   UUID REFERENCES return_requests(return_request_id),
    refund_id           UUID REFERENCES refunds(refund_id),
    party_type          VARCHAR(20) NOT NULL,
    party_id            UUID,
    entry_type          VARCHAR(40) NOT NULL,
    direction           VARCHAR(10) NOT NULL,
    amount              NUMERIC(12, 2) NOT NULL,
    hold_until          TIMESTAMPTZ,
    settlement_status   VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
    fault_party         VARCHAR(30),
    note                TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_ledger_party_type CHECK (
        party_type IN ('PLATFORM', 'FACTORY', 'CARRIER', 'DESIGNER', 'CUSTOMER')
    ),
    CONSTRAINT chk_ledger_entry_type CHECK (
        entry_type IN (
            'ORDER_REVENUE', 'FACTORY_COST', 'CARRIER_FEE', 'GATEWAY_FEE',
            'DESIGNER_ROYALTY', 'PLATFORM_MARGIN', 'REFUND_CUSTOMER',
            'FACTORY_CLAWBACK', 'CARRIER_CLAIM', 'DESIGNER_CLAWBACK',
            'RESHIP_FEE', 'ORDER_CANCEL_REVERSAL'
        )
    ),
    CONSTRAINT chk_ledger_direction CHECK (direction IN ('CREDIT', 'DEBIT')),
    CONSTRAINT chk_ledger_amount CHECK (amount > 0),
    CONSTRAINT chk_ledger_settlement_status CHECK (
        settlement_status IN ('ON_HOLD', 'AVAILABLE', 'SETTLED', 'CANCELED')
    ),
    CONSTRAINT chk_ledger_fault_party CHECK (
        fault_party IS NULL OR fault_party IN ('FACTORY', 'CARRIER', 'DESIGNER_TEECRAFT', 'CUSTOMER')
    )
);

CREATE INDEX idx_ledger_order_created ON financial_ledger_entries (order_id, created_at ASC);
CREATE INDEX idx_ledger_party_escrow ON financial_ledger_entries (party_type, party_id, settlement_status, hold_until);

-- 34. designer_payouts (Chi trả Hoa hồng Designer ngày 15 hàng tháng – Chuẩn Redbubble & Escrow T+7)
CREATE TABLE designer_payouts (
    payout_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    designer_profile_id UUID NOT NULL REFERENCES designer_profiles(designer_profile_id),
    period_month        VARCHAR(7) NOT NULL,
    gross_royalty       NUMERIC(12, 2) NOT NULL DEFAULT 0,
    clawback_amount     NUMERIC(12, 2) NOT NULL DEFAULT 0,
    net_amount          NUMERIC(12, 2) NOT NULL,
    min_threshold       NUMERIC(12, 2) NOT NULL DEFAULT 200000,
    status              VARCHAR(20) NOT NULL DEFAULT 'Pending',
    bank_ref            VARCHAR(120),
    note                TEXT,
    paid_at             TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_designer_payout_period UNIQUE (designer_profile_id, period_month),
    CONSTRAINT chk_payout_gross CHECK (gross_royalty >= 0),
    CONSTRAINT chk_payout_clawback CHECK (clawback_amount >= 0),
    CONSTRAINT chk_payout_threshold CHECK (min_threshold > 0),
    CONSTRAINT chk_payout_status CHECK (
        status IN ('Pending', 'Processing', 'Paid', 'RolledOver', 'Failed')
    )
);

CREATE INDEX idx_payout_period_status ON designer_payouts (period_month, status);

-- 35. partner_settlements (Kỳ đối soát công nợ Xưởng in & 3PL – Cấn trừ Debit Note / Claim)
CREATE TABLE partner_settlements (
    settlement_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    partner_type            VARCHAR(20) NOT NULL,
    partner_id              UUID REFERENCES partners(partner_id),
    partner_code            VARCHAR(50) NOT NULL,
    period_start            DATE NOT NULL,
    period_end              DATE NOT NULL,
    gross_payable           NUMERIC(12, 2) NOT NULL DEFAULT 0,
    debit_note_clawback     NUMERIC(12, 2) NOT NULL DEFAULT 0,
    carrier_claim_recovered NUMERIC(12, 2) NOT NULL DEFAULT 0,
    net_payable             NUMERIC(12, 2) NOT NULL,
    status                  VARCHAR(20) NOT NULL DEFAULT 'Draft',
    approved_by             UUID REFERENCES users(user_id),
    settled_at              TIMESTAMPTZ,
    note                    TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_partner_settlement_period UNIQUE (partner_type, partner_code, period_start, period_end),
    CONSTRAINT chk_settlement_partner_type CHECK (partner_type IN ('FACTORY', 'CARRIER')),
    CONSTRAINT chk_settlement_period CHECK (period_end >= period_start),
    CONSTRAINT chk_settlement_gross CHECK (gross_payable >= 0),
    CONSTRAINT chk_settlement_debit CHECK (debit_note_clawback >= 0),
    CONSTRAINT chk_settlement_claim CHECK (carrier_claim_recovered >= 0),
    CONSTRAINT chk_settlement_status CHECK (
        status IN ('Draft', 'Reconciling', 'Approved', 'Settled')
    )
);

CREATE INDEX idx_settlement_status_period ON partner_settlements (partner_type, status, period_end DESC);

-- 36. auth_otp_tokens (Chặng B: Xác minh Email & Quên mật khẩu)
CREATE TABLE auth_otp_tokens (
    token_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    email           VARCHAR(255) NOT NULL,
    purpose         VARCHAR(30) NOT NULL,
    otp_hash        VARCHAR(255) NOT NULL,
    expires_at      TIMESTAMPTZ NOT NULL,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    used_at         TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_auth_otp_purpose CHECK (purpose IN ('EMAIL_VERIFY', 'PASSWORD_RESET')),
    CONSTRAINT chk_auth_otp_failed CHECK (failed_attempts BETWEEN 0 AND 5)
);

CREATE INDEX idx_auth_otp_lookup ON auth_otp_tokens (LOWER(email), purpose, created_at DESC);

-- 37. product_reviews (Chặng B: Đánh giá sản phẩm từ khách hàng)
CREATE TABLE product_reviews (
    review_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id          UUID NOT NULL REFERENCES products(product_id) ON DELETE CASCADE,
    user_id             UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    order_id            UUID REFERENCES orders(order_id) ON DELETE SET NULL,
    rating              INTEGER NOT NULL,
    comment             TEXT NOT NULL,
    verified_purchase   BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_product_reviews_product_user UNIQUE (product_id, user_id),
    CONSTRAINT chk_product_reviews_rating CHECK (rating BETWEEN 1 AND 5)
);

CREATE INDEX idx_product_reviews_prod_created ON product_reviews (product_id, created_at DESC);

-- 38. wishlists (Chặng B: Danh sách yêu thích theo tài khoản)
CREATE TABLE wishlists (
    wishlist_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    product_id      UUID NOT NULL REFERENCES products(product_id) ON DELETE CASCADE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_wishlists_user_product UNIQUE (user_id, product_id)
);

CREATE INDEX idx_wishlists_user ON wishlists (user_id, created_at DESC);

-- ============================================================================

-- ============================================================================
-- TRIGGERS BẤT BIẾN & APPEND-ONLY TOÀN HỆ THỐNG (NFR-07 & NFR-P4-03)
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

CREATE OR REPLACE FUNCTION prevent_append_only_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Table % is append-only (NFR-07/NFR-P4-03): UPDATE and DELETE are forbidden.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_approval_logs_append_only
    BEFORE UPDATE OR DELETE ON approval_logs
    FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER trg_production_status_history_append_only
    BEFORE UPDATE OR DELETE ON production_status_history
    FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER trg_webhook_logs_append_only
    BEFORE UPDATE OR DELETE ON webhook_logs
    FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER trg_tracking_history_append_only
    BEFORE UPDATE OR DELETE ON tracking_history
    FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER trg_notifications_append_only
    BEFORE UPDATE OR DELETE ON notifications
    FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER trg_financial_ledger_append_only
    BEFORE UPDATE OR DELETE ON financial_ledger_entries
    FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();

-- Bảng 39 (P3): Yêu cầu thu hồi/hủy lệnh in tại xưởng (tách khỏi trạng thái sản xuất)
CREATE TABLE IF NOT EXISTS factory_revoke_requests (
    production_order_id uuid PRIMARY KEY REFERENCES production_orders(production_order_id) ON DELETE CASCADE,
    requested_by uuid NOT NULL REFERENCES users(user_id),
    reason text NOT NULL,
    requested_at timestamptz NOT NULL DEFAULT now(),
    decision text CHECK (decision IN ('ACCEPT', 'REJECT')),
    decided_by uuid REFERENCES users(user_id),
    decided_at timestamptz,
    CHECK ((decision IS NULL) = (decided_at IS NULL))
);

-- ============================================================================
-- 6 TRUY VẤN NGHIỆP VỤ MINH CHỨNG TOÀN HỆ THỐNG (OUTLINE MỤC 4.2 + TÀI CHÍNH)
-- ============================================================================
-- Q1: Hàng đợi kiểm duyệt thiết kế theo thời gian gửi (approvals)
-- Q2: Đơn Approved nhưng chưa có Partner Order ID hoặc đã chạm ngưỡng retry >= 3
-- Q3: Timeline tra cứu đơn hợp nhất P3 + P4 sau xác thực OTP
-- Q4: Doanh thu & số lượng áo bán theo Designer
-- Q5: Tỷ lệ khiếu nại & chi phí hoàn tiền theo fault_party
-- Q6: Tổng hợp giải ngân Designer Payout qua hạn Escrow T+7 ngày (không có ReturnRequest mở)
