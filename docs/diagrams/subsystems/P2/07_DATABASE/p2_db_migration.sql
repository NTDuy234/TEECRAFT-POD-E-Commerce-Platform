-- ============================================================================
-- TeeCraft – Phân hệ P2: Storefront, Identity/RBAC, Order & Payment
-- PostgreSQL Migration DDL (Đúng 10 bảng sở hữu độc quyền P2 theo Biên bản 18/11)
-- Sinh viên phụ trách: Lê Minh Đức (MSSV: 24520317)
--
-- THỨ TỰ MIGRATION TOÀN HỆ THỐNG 35 BẢNG (KHÔNG LỖI KHÓA NGOẠI):
--   Bước 1: Nhóm Identity (P2): roles, users, addresses (3 bảng)
--   Bước 2: Nhóm Catalog (P1): 8 bảng trong p1_db_migration.sql (FK -> users)
--   Bước 3: Nhóm Storefront/Order/Payment (P2): products, product_variants,
--           carts, cart_items, orders, order_items, payments (7 bảng còn lại)
--   Bước 4: Nhóm Moderation/Production (P3): 7 bảng trong p3_db_migration.sql
--   Bước 5: Nhóm Logistics/After-sales & Sổ cái (P4): 10 bảng trong p4_db_migration.sql
--
-- LƯU Ý ĐỒNG BỘ LIÊN PHÂN HỆ:
--   • Toàn bộ PK/FK sử dụng UUID thống nhất 100% với P1, P3, P4.
--   • Bảng `order_events` trong prototype SQLite là Outbox kỹ thuật, KHÔNG
--     tính vào 35 bảng nghiệp vụ chuẩn hóa.
--   • P2 lưu `orders.order_code` (cho P4 OTP Track) và `orders.shipping_address_ref`
--     + `shipping_address_snapshot` (truy xuất từ P3->P4 qua production.order.packed).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- NHÓM A: IDENTITY & RBAC DÙNG CHUNG (3 BẢNG – CHẠY TRƯỚC P1)
-- ----------------------------------------------------------------------------

-- 1. Bảng roles (Phân quyền 5 vai trò toàn hệ thống NFR-07)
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

-- 2. Bảng users (Tài khoản người dùng – Đồng thuận NĐ 13/2023 NFR-08)
CREATE TABLE users (
    user_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id             UUID NOT NULL REFERENCES roles(role_id),
    email               VARCHAR(255) NOT NULL,
    phone               VARCHAR(20),
    full_name           VARCHAR(150) NOT NULL,
    password_hash       VARCHAR(255) NOT NULL,
    consent_nd13_at     TIMESTAMPTZ NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_users_email UNIQUE (email),
    CONSTRAINT chk_users_status CHECK (status IN ('ACTIVE', 'LOCKED', 'INACTIVE'))
);

CREATE INDEX idx_users_role_status ON users (role_id, status);

-- 3. Bảng addresses (Sổ địa chỉ giao hàng của người dùng)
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

-- ----------------------------------------------------------------------------
-- NHÓM B: STOREFRONT, CART, ORDER & PAYMENT (7 BẢNG – CHẠY SAU P1)
-- ----------------------------------------------------------------------------

-- 4. Bảng products (Bản đọc Catalog công khai trên Storefront từ P1 Design.Published)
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

-- 5. Bảng product_variants (Biến thể size / màu / SKU & trạng thái bán FR-F-12)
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

-- 6. Bảng carts (Giỏ hàng duy nhất đang hoạt động của mỗi Customer)
CREATE TABLE carts (
    cart_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id             UUID NOT NULL REFERENCES users(user_id),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_carts_user_id UNIQUE (user_id)
);

-- 7. Bảng cart_items (Các dòng biến thể trong giỏ hàng; số lượng 1..99)
CREATE TABLE cart_items (
    cart_item_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cart_id             UUID NOT NULL REFERENCES carts(cart_id) ON DELETE CASCADE,
    product_id          UUID NOT NULL REFERENCES products(product_id),
    variant_id          UUID NOT NULL REFERENCES product_variants(variant_id),
    design_version_id   UUID NOT NULL REFERENCES design_versions(version_id),
    quantity            INTEGER NOT NULL DEFAULT 1,
    added_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_cart_items_cart_variant UNIQUE (cart_id, variant_id),
    CONSTRAINT chk_cart_items_qty CHECK (quantity BETWEEN 1 AND 99)
);

-- 8. Bảng orders (Đơn hàng – 11 trạng thái chuẩn Status Dictionary A3)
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

-- 9. Bảng order_items (Snapshot từng dòng sản phẩm khi đặt hàng)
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

-- 10. Bảng payments (Giao dịch thanh toán & hoàn tiền idempotent NFR-09)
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
    CONSTRAINT chk_payments_gateway CHECK (gateway IN ('VNPAY', 'MOMO', 'VIETQR', 'MOCK_SANDBOX')),
    CONSTRAINT chk_payments_amount CHECK (amount > 0),
    CONSTRAINT chk_payments_status CHECK (
        status IN ('Pending', 'Success', 'Failed', 'Timeout', 'Refunded')
    )
);

CREATE INDEX idx_payments_order_status ON payments (order_id, status);
