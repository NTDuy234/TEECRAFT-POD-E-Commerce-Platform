-- Chặng A: Đồng bộ 9 phôi áo / 6 chất liệu / 5 màu / size S–3XL, lưu tùy biến vào cart_items/order_items, và hỗ trợ REPRINT

BEGIN;

-- 1. Mở rộng bảng blank_products đủ 9 phôi áo 3D & đơn giá sỉ/lẻ
ALTER TABLE blank_products
    ADD COLUMN IF NOT EXISTS garment_key VARCHAR(40) NOT NULL DEFAULT 'crew-tee',
    ADD COLUMN IF NOT EXISTS category VARCHAR(60) NOT NULL DEFAULT 'Áo thun',
    ADD COLUMN IF NOT EXISTS default_fabric VARCHAR(40) NOT NULL DEFAULT 'compact-250',
    ADD COLUMN IF NOT EXISTS retail_price_delta NUMERIC(12, 2) NOT NULL DEFAULT 0;

UPDATE blank_products
SET garment_key = 'crew-tee', category = 'Áo thun', default_fabric = 'compact-250', retail_price_delta = 0, base_cost = 140000
WHERE blank_product_id = '40000000-0000-4000-8000-000000000001';

UPDATE blank_products
SET garment_key = 'crew-tee', category = 'Áo thun', default_fabric = 'basic-180', retail_price_delta = 0, base_cost = 125000
WHERE blank_product_id = '40000000-0000-4000-8000-000000000002';

UPDATE blank_products
SET garment_key = 'oversize-tee', category = 'Áo thun', default_fabric = 'heavy-320', retail_price_delta = 10000, base_cost = 150000
WHERE blank_product_id = '40000000-0000-4000-8000-000000000003';

INSERT INTO blank_products (
    blank_product_id, name, brand, base_color, available_colors_json,
    print_area, print_area_spec_json, base_cost, status,
    garment_key, category, default_fabric, retail_price_delta
) VALUES
    ('40000000-0000-4000-8000-000000000004', 'Áo thun Tay dài Bo gấu 250gsm', 'CoolBlank VN', 'Đen Classic', '["#22252A","#1F2A44","#F8FAFC","#94A3B8","#1E5641"]'::jsonb, 'FRONT_35X45', '{"width_cm":35,"height_cm":45,"dpi":300}'::jsonb, 165000, 'ACTIVE', 'long-sleeve', 'Áo thun', 'compact-250', 35000),
    ('40000000-0000-4000-8000-000000000005', 'Heavyweight Boxy Dày 320gsm', 'SaigonTee', 'Đen Classic', '["#22252A","#1F2A44","#F8FAFC","#94A3B8","#1E5641"]'::jsonb, 'FRONT_35X45', '{"width_cm":35,"height_cm":45,"dpi":300}'::jsonb, 175000, 'ACTIVE', 'heavy-boxy', 'Phôi nặng', 'heavy-320', 30000),
    ('40000000-0000-4000-8000-000000000006', 'Hoodie Nỉ bông 400gsm', 'SaigonTee', 'Đen Classic', '["#22252A","#1F2A44","#F8FAFC","#94A3B8","#1E5641"]'::jsonb, 'FRONT_35X40', '{"width_cm":35,"height_cm":40,"dpi":300}'::jsonb, 235000, 'ACTIVE', 'hoodie', 'Phôi nặng', 'fleece-400', 130000),
    ('40000000-0000-4000-8000-000000000007', 'Sweatshirt Cổ tròn 400gsm', 'SaigonTee', 'Đen Classic', '["#22252A","#1F2A44","#F8FAFC","#94A3B8","#1E5641"]'::jsonb, 'FRONT_35X45', '{"width_cm":35,"height_cm":45,"dpi":300}'::jsonb, 210000, 'ACTIVE', 'sweatshirt', 'Phôi nặng', 'fleece-400', 90000),
    ('40000000-0000-4000-8000-000000000008', 'Áo khoác Zip Nỉ YKK 400gsm', 'SaigonTee', 'Đen Classic', '["#22252A","#1F2A44","#F8FAFC","#94A3B8","#1E5641"]'::jsonb, 'BACK_35X45', '{"width_cm":35,"height_cm":45,"dpi":300}'::jsonb, 250000, 'ACTIVE', 'zip-hoodie', 'Áo khoác', 'fleece-400', 150000),
    ('40000000-0000-4000-8000-000000000009', 'Áo khoác Bomber Dù Twill', 'CoolBlank VN', 'Đen Classic', '["#22252A","#1F2A44","#F8FAFC","#94A3B8","#1E5641"]'::jsonb, 'BACK_35X45', '{"width_cm":35,"height_cm":45,"dpi":300}'::jsonb, 285000, 'ACTIVE', 'bomber', 'Áo khoác', 'twill-tech', 180000),
    ('40000000-0000-4000-8000-000000000010', 'Áo khoác Coach Streetwear', 'CoolBlank VN', 'Đen Classic', '["#22252A","#1F2A44","#F8FAFC","#94A3B8","#1E5641"]'::jsonb, 'BACK_35X45', '{"width_cm":35,"height_cm":45,"dpi":300}'::jsonb, 265000, 'ACTIVE', 'coach', 'Áo khoác', 'twill-tech', 160000)
ON CONFLICT (blank_product_id) DO UPDATE SET
    garment_key = EXCLUDED.garment_key,
    category = EXCLUDED.category,
    default_fabric = EXCLUDED.default_fabric,
    retail_price_delta = EXCLUDED.retail_price_delta,
    base_cost = EXCLUDED.base_cost,
    available_colors_json = EXCLUDED.available_colors_json,
    status = 'ACTIVE';

-- 2. Lưu đầy đủ tùy biến phôi/vải/giới tính/mặt in trong cart_items & order_items
ALTER TABLE cart_items
    ADD COLUMN IF NOT EXISTS garment_key VARCHAR(40) NOT NULL DEFAULT 'crew-tee',
    ADD COLUMN IF NOT EXISTS fabric_key VARCHAR(40) NOT NULL DEFAULT 'compact-250',
    ADD COLUMN IF NOT EXISTS gender_fit VARCHAR(20) NOT NULL DEFAULT 'Unisex',
    ADD COLUMN IF NOT EXISTS print_side VARCHAR(20) NOT NULL DEFAULT 'Mặt trước',
    ADD COLUMN IF NOT EXISTS blank_style VARCHAR(200) NOT NULL DEFAULT 'Áo thun Cổ tròn (Unisex) · Cotton Compact 250gsm';

ALTER TABLE cart_items DROP CONSTRAINT IF EXISTS uq_cart_items_cart_variant;
ALTER TABLE cart_items DROP CONSTRAINT IF EXISTS uq_cart_items_option_combo;
ALTER TABLE cart_items
    ADD CONSTRAINT uq_cart_items_option_combo
    UNIQUE (cart_id, variant_id, garment_key, fabric_key, gender_fit, print_side);

ALTER TABLE order_items
    ADD COLUMN IF NOT EXISTS garment_key VARCHAR(40) NOT NULL DEFAULT 'crew-tee',
    ADD COLUMN IF NOT EXISTS fabric_key VARCHAR(40) NOT NULL DEFAULT 'compact-250',
    ADD COLUMN IF NOT EXISTS gender_fit VARCHAR(20) NOT NULL DEFAULT 'Unisex',
    ADD COLUMN IF NOT EXISTS print_side VARCHAR(20) NOT NULL DEFAULT 'Mặt trước',
    ADD COLUMN IF NOT EXISTS blank_style_snapshot VARCHAR(200) NOT NULL DEFAULT 'Áo thun Cổ tròn (Unisex) · Cotton Compact 250gsm';

-- 3. Hỗ trợ REPRINT trong production_orders & shipments
ALTER TABLE production_orders
    ADD COLUMN IF NOT EXISTS return_request_id UUID REFERENCES return_requests(return_request_id),
    ADD COLUMN IF NOT EXISTS is_reprint BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE production_orders DROP CONSTRAINT IF EXISTS uq_production_orders_order_id;
CREATE UNIQUE INDEX IF NOT EXISTS uq_production_orders_initial_order
    ON production_orders (order_id) WHERE return_request_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_production_orders_reprint_return
    ON production_orders (return_request_id) WHERE return_request_id IS NOT NULL;

ALTER TABLE shipments DROP CONSTRAINT IF EXISTS uq_shipments_order_id;
CREATE UNIQUE INDEX IF NOT EXISTS uq_shipments_production_order
    ON shipments (production_order_id);

-- 4. Đồng bộ giá size & sinh đủ biến thể 5 màu x 6 size (S..3XL) cho toàn bộ sản phẩm đang Published
UPDATE product_variants
SET price_delta = CASE size
    WHEN 'XL' THEN 20000
    WHEN '2XL' THEN 35000
    WHEN '3XL' THEN 45000
    ELSE 0
END
WHERE size IN ('S', 'M', 'L', 'XL', '2XL', '3XL');

INSERT INTO product_variants (product_id, blank_product_id, sku, size, color, price_delta, stock, is_available)
SELECT
    p.product_id,
    p.blank_product_id,
    format('TC-%s-%s-%s', upper(substring(replace(p.product_id::text, '-', ''), 1, 8)), c.color_code, s.size_code),
    s.size_code,
    c.color_name,
    s.price_delta,
    100,
    TRUE
FROM products p
CROSS JOIN (
    VALUES
        ('Đen Classic', 'BLK'),
        ('Xanh Navy', 'NVY'),
        ('Trắng Tinh', 'WHT'),
        ('Xám Heather', 'GRY'),
        ('Xanh Rừng', 'GRN')
) AS c(color_name, color_code)
CROSS JOIN (
    VALUES
        ('S', 0),
        ('M', 0),
        ('L', 0),
        ('XL', 20000),
        ('2XL', 35000),
        ('3XL', 45000)
) AS s(size_code, price_delta)
WHERE p.status = 'Published'
ON CONFLICT (product_id, size, color) DO UPDATE SET
    price_delta = EXCLUDED.price_delta;

COMMIT;
