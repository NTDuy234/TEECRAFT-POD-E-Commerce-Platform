-- Chặng B: Xác minh Email, Quên mật khẩu, Đánh giá sản phẩm (Reviews) & Danh sách yêu thích (Wishlists)

BEGIN;

-- 1. Cột email_verified_at cho bảng users + bảng auth_otp_tokens cho Verify Email / Forgot Password
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;

UPDATE users
SET email_verified_at = COALESCE(email_verified_at, created_at)
WHERE email IN (
    'minhanh@example.com',
    'hamy@example.com',
    'linh.nguyen@studio.vn',
    'reviewer@teecraft.vn',
    'ops@teecraft.vn',
    'admin@teecraft.vn'
);

CREATE TABLE IF NOT EXISTS auth_otp_tokens (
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

CREATE INDEX IF NOT EXISTS idx_auth_otp_lookup ON auth_otp_tokens (LOWER(email), purpose, created_at DESC);

-- 2. Bảng product_reviews (Đánh giá & nhận xét từ người mua thật)
CREATE TABLE IF NOT EXISTS product_reviews (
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

CREATE INDEX IF NOT EXISTS idx_product_reviews_prod_created ON product_reviews (product_id, created_at DESC);

-- 3. Bảng wishlists (Yêu thích theo tài khoản)
CREATE TABLE IF NOT EXISTS wishlists (
    wishlist_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    product_id      UUID NOT NULL REFERENCES products(product_id) ON DELETE CASCADE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_wishlists_user_product UNIQUE (user_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_wishlists_user ON wishlists (user_id, created_at DESC);

-- 4. Seed đánh giá mẫu ban đầu từ tài khoản khách hàng cho các sản phẩm đang Published
INSERT INTO product_reviews (product_id, user_id, rating, comment, verified_purchase, created_at)
SELECT
    p.product_id,
    u.user_id,
    5,
    'Vải cotton đứng phom, hình in DTG sắc nét, giặt máy không bong tróc.',
    TRUE,
    NOW() - ((row_number() OVER (ORDER BY p.published_at DESC)) || ' hours')::interval
FROM products p
CROSS JOIN LATERAL (
    SELECT user_id FROM users WHERE email = 'minhanh@example.com' LIMIT 1
) u
JOIN designs d ON d.design_id = p.design_id
WHERE p.status = 'Published' AND d.source_type = 'DESIGNER_UPLOAD'
ON CONFLICT (product_id, user_id) DO NOTHING;

INSERT INTO product_reviews (product_id, user_id, rating, comment, verified_purchase, created_at)
SELECT
    p.product_id,
    u.user_id,
    5,
    'Đóng gói chỉn chu, giao nhanh đúng hẹn và màu áo chuẩn như trên bản xem trước 3D.',
    TRUE,
    NOW() - ((row_number() OVER (ORDER BY p.published_at DESC)) || ' days')::interval
FROM products p
CROSS JOIN LATERAL (
    SELECT user_id FROM users WHERE email = 'hamy@example.com' LIMIT 1
) u
JOIN designs d ON d.design_id = p.design_id
WHERE p.status = 'Published' AND d.source_type = 'DESIGNER_UPLOAD'
LIMIT 10
ON CONFLICT (product_id, user_id) DO NOTHING;

COMMIT;
