-- Hide automated test artifacts from Storefront catalog & seed all featured Storefront items 1:1
UPDATE products p
SET status = 'TakenDown', updated_at = NOW()
FROM designs d
WHERE d.design_id = p.design_id AND d.title LIKE 'E2E Artwork %' AND p.status = 'Published';

UPDATE designs
SET status = 'TakenDown', updated_at = NOW()
WHERE title LIKE 'E2E Artwork %' AND status = 'Published';

DO $$
DECLARE
    v_designer_prof UUID := '30000000-0000-4000-8000-000000000001';
    v_blank_heavy   UUID := '40000000-0000-4000-8000-000000000001';
    v_cat_default   UUID := '50000000-0000-4000-8000-000000000002';
    v_item RECORD;
    v_des_id UUID;
    v_ver_id UUID;
    v_mok_id UUID;
    v_prod_id UUID;
    v_sz TEXT;
    v_idx INT := 0;
BEGIN
    FOR v_item IN
        SELECT * FROM (VALUES
            ('Sài Gòn Sau Nửa Đêm', 329000),
            ('Hổ Đông Dương',       349000),
            ('Mất Tín Hiệu',        299000),
            ('Đường Phố 1995',      319000),
            ('Đêm Không Ngủ',       329000),
            ('Cà Phê & Hạn Chót',   289000),
            ('Dáng Hình Thành Phố', 309000),
            ('Tự Do Trong Tim',     319000),
            ('Sóng Biển Miền Trung',349000),
            ('Hẻm Nhỏ Sài Gòn',     329000),
            ('Mèo Bất Cần',         299000),
            ('Vệt Nắng',            289000),
            ('Nhiệt Đới Mới',       359000),
            ('Kẻ Mộng Mơ',          319000),
            ('Trạm Cuối',           339000),
            ('Phượng Hoàng',        379000),
            ('Bình Minh 05:30',     309000),
            ('Ngoài Vùng Phủ Sóng', 299000),
            ('Hà Nội Mùa Thu',      349000),
            ('Đi Chậm Lại',         289000),
            ('Khối Hình 01',        319000),
            ('Mê Cung Đô Thị',      339000),
            ('Trống Đồng Mới',      389000)
        ) AS t(title, price)
    LOOP
        v_idx := v_idx + 1;
        IF NOT EXISTS (SELECT 1 FROM products WHERE title = v_item.title) THEN
            v_des_id := gen_random_uuid();
            v_ver_id := gen_random_uuid();
            v_mok_id := gen_random_uuid();
            v_prod_id := gen_random_uuid();

            INSERT INTO designs (design_id, designer_id, category_id, title, description, base_price, source_type, license, status, published_at)
            VALUES (v_des_id, v_designer_prof, v_cat_default, v_item.title, 'Thiết kế độc quyền tại TeeCraft Studio, chuẩn in DTG 300 DPI.', v_item.price, 'DESIGNER_UPLOAD', 'Bản quyền TeeCraft Studio', 'Published', NOW());

            INSERT INTO design_versions (version_id, design_id, version_no, file_key, file_hash, file_format, file_size_bytes, width_px, height_px, dpi)
            VALUES (v_ver_id, v_des_id, 1, format('featured/design-%s.png', v_idx), md5('feat-hash-' || v_item.title) || md5('salt-' || v_idx), 'PNG', 6400000, 3000, 3600, 300);

            UPDATE designs SET current_version_id = v_ver_id WHERE design_id = v_des_id;

            INSERT INTO mockups (mockup_id, version_id, blank_product_id, image_key, placement, color, is_primary)
            VALUES (v_mok_id, v_ver_id, v_blank_heavy, format('featured/mockup-%s.webp', v_idx), 'FRONT', 'Đen Classic', TRUE);

            INSERT INTO products (product_id, design_id, design_version_id, mockup_id, blank_product_id, title, base_price, status, published_at)
            VALUES (v_prod_id, v_des_id, v_ver_id, v_mok_id, v_blank_heavy, v_item.title, v_item.price, 'Published', NOW());

            FOREACH v_sz IN ARRAY ARRAY['M', 'L', 'XL'] LOOP
                INSERT INTO product_variants (product_id, blank_product_id, sku, size, color, price_delta, stock, is_available)
                VALUES (v_prod_id, v_blank_heavy, format('TC-FEAT-%s-%s', lpad(v_idx::text, 2, '0'), v_sz), v_sz, 'Đen Classic', 0, 100, TRUE);
            END LOOP;
        END IF;
    END LOOP;
END $$;
