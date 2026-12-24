-- ============================================================================
-- TEECRAFT SEED DATA (Idempotent — P1, P2, P3, P4 + 500 Catalog Seed FR-D-07)
-- Chạy ngay sau 04_teecraft_master_35_tables.sql khi khởi tạo PostgreSQL
-- ============================================================================

DO $$
DECLARE
    v_role_customer UUID := '10000000-0000-4000-8000-000000000001';
    v_role_designer UUID := '10000000-0000-4000-8000-000000000002';
    v_role_reviewer UUID := '10000000-0000-4000-8000-000000000003';
    v_role_ops      UUID := '10000000-0000-4000-8000-000000000004';
    v_role_admin    UUID := '10000000-0000-4000-8000-000000000005';

    v_user_cust1    UUID := '20000000-0000-4000-8000-000000000001';
    v_user_cust2    UUID := '20000000-0000-4000-8000-000000000002';
    v_user_designer UUID := '20000000-0000-4000-8000-000000000003';
    v_user_reviewer UUID := '20000000-0000-4000-8000-000000000004';
    v_user_ops      UUID := '20000000-0000-4000-8000-000000000005';
    v_user_admin    UUID := '20000000-0000-4000-8000-000000000006';

    v_designer_prof UUID := '30000000-0000-4000-8000-000000000001';
    v_blank_heavy   UUID := '40000000-0000-4000-8000-000000000001';
    v_blank_classic UUID := '40000000-0000-4000-8000-000000000002';
    v_blank_boxy    UUID := '40000000-0000-4000-8000-000000000003';

    v_cat_ids       UUID[] := ARRAY[
        '50000000-0000-4000-8000-000000000001'::UUID,
        '50000000-0000-4000-8000-000000000002'::UUID,
        '50000000-0000-4000-8000-000000000003'::UUID,
        '50000000-0000-4000-8000-000000000004'::UUID,
        '50000000-0000-4000-8000-000000000005'::UUID,
        '50000000-0000-4000-8000-000000000006'::UUID
    ];
    v_tag_vn        UUID := '51000000-0000-4000-8000-000000000001';
    v_tag_street    UUID := '51000000-0000-4000-8000-000000000002';
    v_tag_minimal   UUID := '51000000-0000-4000-8000-000000000003';

    v_partner_1     UUID := '60000000-0000-4000-8000-000000000001';
    v_partner_2     UUID := '60000000-0000-4000-8000-000000000002';

    v_des_pub       UUID := '70000000-0000-4000-8000-000000000001';
    v_ver_pub       UUID := '71000000-0000-4000-8000-000000000001';
    v_mok_pub       UUID := '72000000-0000-4000-8000-000000000001';
    v_prod_pub      UUID := '73000000-0000-4000-8000-000000000001';
    v_var_pub_l     UUID := '74000000-0000-4000-8000-000000000001';
    v_var_pub_xl    UUID := '74000000-0000-4000-8000-000000000002';

    v_des_sub       UUID := '70000000-0000-4000-8000-000000000002';
    v_ver_sub       UUID := '71000000-0000-4000-8000-000000000002';
    v_des_rej       UUID := '70000000-0000-4000-8000-000000000003';
    v_ver_rej       UUID := '71000000-0000-4000-8000-000000000003';

    v_app_pub       UUID := '80000000-0000-4000-8000-000000000001';
    v_app_sub       UUID := '80000000-0000-4000-8000-000000000002';
    v_app_rej       UUID := '80000000-0000-4000-8000-000000000003';

    v_ord_1         UUID := '90000000-0000-4000-8000-000000000001';
    v_ord_2         UUID := '90000000-0000-4000-8000-000000000002';
    v_ord_item_1    UUID := '91000000-0000-4000-8000-000000000001';
    v_ord_item_2    UUID := '91000000-0000-4000-8000-000000000002';
    v_pay_1         UUID := '92000000-0000-4000-8000-000000000001';
    v_pay_2         UUID := '92000000-0000-4000-8000-000000000002';

    v_po_1          UUID := 'a0000000-0000-4000-8000-000000000001';
    v_po_2          UUID := 'a0000000-0000-4000-8000-000000000002';
    v_ship_2        UUID := 'b0000000-0000-4000-8000-000000000002';
    v_ret_2         UUID := 'c0000000-0000-4000-8000-000000000002';
    v_ref_2         UUID := 'd0000000-0000-4000-8000-000000000002';

    i               INTEGER;
    v_seed_des_id   UUID;
    v_seed_ver_id   UUID;
    v_seed_mok_id   UUID;
    v_seed_prod_id  UUID;
BEGIN
    IF EXISTS (SELECT 1 FROM roles WHERE code = 'CUSTOMER') THEN
        RETURN;
    END IF;

    -- 1. Roles (5 vai trò chuẩn NFR-07)
    INSERT INTO roles (role_id, code, name) VALUES
        (v_role_customer, 'CUSTOMER', 'Khách hàng'),
        (v_role_designer, 'DESIGNER', 'Nhà thiết kế'),
        (v_role_reviewer, 'REVIEWER', 'Kiểm duyệt viên SHTT'),
        (v_role_ops,      'OPS',      'Nhân viên Vận hành'),
        (v_role_admin,    'ADMIN',    'Quản trị viên hệ thống');

    -- 2. Users (Demo password hash placeholder) & Addresses
    INSERT INTO users (user_id, role_id, email, phone, full_name, password_hash, consent_nd13_at, status) VALUES
        (v_user_cust1,    v_role_customer, 'minhanh@example.com',    '0903421886', 'Nguyễn Minh Anh', '$2b$10$teecraftdemoplaceholderhash000000000000000001', NOW(), 'ACTIVE'),
        (v_user_cust2,    v_role_customer, 'hamy@example.com',       '0977240315', 'Lê Hà My',        '$2b$10$teecraftdemoplaceholderhash000000000000000002', NOW(), 'ACTIVE'),
        (v_user_designer, v_role_designer, 'linh.nguyen@studio.vn',  '0912000111', 'Linh Nguyễn',     '$2b$10$teecraftdemoplaceholderhash000000000000000003', NOW(), 'ACTIVE'),
        (v_user_reviewer, v_role_reviewer, 'reviewer@teecraft.vn',   '0912000222', 'Trần Thu Thảo',   '$2b$10$teecraftdemoplaceholderhash000000000000000004', NOW(), 'ACTIVE'),
        (v_user_ops,      v_role_ops,      'ops@teecraft.vn',        '0912000333', 'Nguyễn Tuấn Duy', '$2b$10$teecraftdemoplaceholderhash000000000000000005', NOW(), 'ACTIVE'),
        (v_user_admin,    v_role_admin,    'admin@teecraft.vn',      '0912000444', 'Quản trị TeeCraft','$2b$10$teecraftdemoplaceholderhash000000000000000006', NOW(), 'ACTIVE');

    INSERT INTO addresses (user_id, recipient_name, phone, street_address, ward, district, province, is_default) VALUES
        (v_user_cust1, 'Nguyễn Minh Anh', '0903421886', '128 Nguyễn Trãi', 'Phường 3', 'Quận 5', 'TP. Hồ Chí Minh', TRUE),
        (v_user_cust2, 'Lê Hà My',        '0977240315', '21 Hải Phòng',    'Thạch Thang', 'Hải Châu', 'Đà Nẵng', TRUE);

    -- 3. Designer Profile, Categories, Tags, Blank Products (P1)
    INSERT INTO designer_profiles (designer_profile_id, user_id, display_name, bio, status) VALUES
        (v_designer_prof, v_user_designer, 'Linh Nguyễn', 'Họa sĩ minh họa văn hóa đường phố Việt Nam.', 'ACTIVE');

    INSERT INTO categories (category_id, name, slug) VALUES
        (v_cat_ids[1], 'Nghệ thuật Việt',     'nghe-thuat-viet'),
        (v_cat_ids[2], 'Bộ sưu tập Đô thị',   'bo-suu-tap-do-thi'),
        (v_cat_ids[3], 'Đồ họa tối giản',     'do-hoa-toi-gian'),
        (v_cat_ids[4], 'Văn hóa Gen Z',       'van-hoa-gen-z'),
        (v_cat_ids[5], 'Cảm hứng Hoài cổ',    'cam-hung-hoai-co'),
        (v_cat_ids[6], 'Thiên nhiên',         'thien-nhien');

    INSERT INTO tags (tag_id, name, slug) VALUES
        (v_tag_vn,      'Nghệ thuật Việt', 'nghe-thuat-viet'),
        (v_tag_street,  'Đường phố',       'duong-pho'),
        (v_tag_minimal, 'Tối giản',        'toi-gian');

    INSERT INTO blank_products (blank_product_id, name, brand, base_color, available_colors_json, print_area, print_area_spec_json, base_cost, status) VALUES
        (v_blank_heavy,   'Áo thun Cotton Dày Heavyweight 250gsm', 'CoolBlank VN', 'Đen Classic', '["#22252A","#1F2A44","#F8FAFC","#1E5641"]'::jsonb, 'FRONT_35X45', '{"width_cm":35,"height_cm":45,"dpi":300}'::jsonb, 140000, 'ACTIVE'),
        (v_blank_classic, 'Áo thun Cổ tròn Classic 220gsm',       'CoolBlank VN', 'Trắng Tinh',  '["#F8FAFC","#22252A","#94A3B8"]'::jsonb,           'FRONT_35X45', '{"width_cm":35,"height_cm":45,"dpi":300}'::jsonb, 125000, 'ACTIVE'),
        (v_blank_boxy,    'Áo thun Form rộng Boxy Fit',           'SaigonTee',    'Xanh Navy',   '["#1F2A44","#22252A","#F8FAFC"]'::jsonb,           'FRONT_35X45', '{"width_cm":35,"height_cm":45,"dpi":300}'::jsonb, 150000, 'ACTIVE');

    -- 4. Core Demo Designs (Published / Submitted / Rejected)
    INSERT INTO designs (design_id, designer_id, category_id, title, description, base_price, source_type, license, status, published_at) VALUES
        (v_des_pub, v_designer_prof, v_cat_ids[2], 'Sài Gòn Sau Nửa Đêm', 'Ánh đèn đêm phố đi bộ Sài Gòn.', 329000, 'DESIGNER_UPLOAD', 'Tác giả sở hữu toàn bộ bản quyền', 'Published', NOW() - INTERVAL '10 days'),
        (v_des_sub, v_designer_prof, v_cat_ids[1], 'Rồng Neon',           'Hình tượng rồng Việt phối ánh sáng hiện đại.', 369000, 'DESIGNER_UPLOAD', 'Tác giả sở hữu toàn bộ bản quyền', 'Submitted', NULL),
        (v_des_rej, v_designer_prof, v_cat_ids[3], 'Nhịp Điệu Thành Phố', 'Đường nét hình học giờ cao điểm.', 299000, 'DESIGNER_UPLOAD', 'Tác giả sở hữu toàn bộ bản quyền', 'Rejected', NULL);

    INSERT INTO design_versions (version_id, design_id, version_no, file_key, file_hash, file_format, file_size_bytes, width_px, height_px, dpi) VALUES
        (v_ver_pub, v_des_pub, 1, 'designs/saigon-after-dark-v1.png', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'PNG', 12400000, 4800, 5600, 300),
        (v_ver_sub, v_des_sub, 1, 'designs/rong-neon-v1.png',         '8f434346648f6b96df89dda901c5176b10a6d83961dd3c1ac88b59b2dc327aa4', 'PNG', 11200000, 4800, 5600, 300),
        (v_ver_rej, v_des_rej, 1, 'designs/nhip-dieu-v1.png',         '4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a', 'PNG',  8400000, 2400, 2400, 300);

    UPDATE designs SET current_version_id = v_ver_pub WHERE design_id = v_des_pub;
    UPDATE designs SET current_version_id = v_ver_sub WHERE design_id = v_des_sub;
    UPDATE designs SET current_version_id = v_ver_rej WHERE design_id = v_des_rej;

    INSERT INTO design_tags (design_id, tag_id) VALUES
        (v_des_pub, v_tag_street),
        (v_des_sub, v_tag_vn),
        (v_des_rej, v_tag_minimal);

    INSERT INTO mockups (mockup_id, version_id, blank_product_id, image_key, placement, color, scale, offset_x, offset_y, rotation_deg, is_primary) VALUES
        (v_mok_pub, v_ver_pub, v_blank_heavy, 'mockups/saigon-after-dark-black.webp', 'FRONT', 'Đen Classic', 1.00, 0.00, -6.00, 0.00, TRUE);

    INSERT INTO products (product_id, design_id, design_version_id, mockup_id, blank_product_id, title, base_price, status, published_at) VALUES
        (v_prod_pub, v_des_pub, v_ver_pub, v_mok_pub, v_blank_heavy, 'Sài Gòn Sau Nửa Đêm', 329000, 'Published', NOW() - INTERVAL '10 days');

    INSERT INTO product_variants (variant_id, product_id, blank_product_id, sku, size, color, price_delta, stock, is_available) VALUES
        (v_var_pub_l,  v_prod_pub, v_blank_heavy, 'TC-001-BLK-L',  'L',  'Đen Classic', 0,     120, TRUE),
        (v_var_pub_xl, v_prod_pub, v_blank_heavy, 'TC-001-BLK-XL', 'XL', 'Đen Classic', 20000,  85, TRUE);

    -- 5. Seed 500 Catalog Products (FR-D-07 & NFR-06)
    FOR i IN 1..500 LOOP
        v_seed_des_id  := gen_random_uuid();
        v_seed_ver_id  := gen_random_uuid();
        v_seed_mok_id  := gen_random_uuid();
        v_seed_prod_id := gen_random_uuid();

        INSERT INTO designs (design_id, designer_id, category_id, title, description, base_price, source_type, source_url, license, status, published_at)
        VALUES (
            v_seed_des_id,
            v_designer_prof,
            v_cat_ids[1 + (i % 6)],
            format('TeeCraft Studio Seed #%s', lpad(i::text, 3, '0')),
            format('Mẫu áo thun đồ họa seed học thuật số %s đạt chuẩn in DTG 300 DPI.', i),
            289000 + ((i % 10) * 10000),
            'SEED_IMPORT',
            format('https://teecraft.vn/seed/catalog/%s', i),
            'CC0 / Academic Demo License',
            'Published',
            NOW() - (i || ' minutes')::interval
        );

        INSERT INTO design_versions (version_id, design_id, version_no, file_key, file_hash, file_format, file_size_bytes, width_px, height_px, dpi)
        VALUES (
            v_seed_ver_id,
            v_seed_des_id,
            1,
            format('seed/designs/seed-%s.png', lpad(i::text, 3, '0')),
            md5(format('teecraft-seed-hash-%s', i)) || md5(format('teecraft-seed-salt-%s', i)),
            'PNG',
            5242880,
            3000,
            3600,
            300
        );

        UPDATE designs SET current_version_id = v_seed_ver_id WHERE design_id = v_seed_des_id;

        INSERT INTO mockups (mockup_id, version_id, blank_product_id, image_key, placement, color, is_primary)
        VALUES (
            v_seed_mok_id,
            v_seed_ver_id,
            v_blank_heavy,
            format('seed/mockups/seed-%s.webp', lpad(i::text, 3, '0')),
            'FRONT',
            'Đen Classic',
            TRUE
        );

        INSERT INTO products (product_id, design_id, design_version_id, mockup_id, blank_product_id, title, base_price, status, published_at)
        VALUES (
            v_seed_prod_id,
            v_seed_des_id,
            v_seed_ver_id,
            v_seed_mok_id,
            v_blank_heavy,
            format('TeeCraft Studio Seed #%s', lpad(i::text, 3, '0')),
            289000 + ((i % 10) * 10000),
            'Published',
            NOW() - (i || ' minutes')::interval
        );

        INSERT INTO product_variants (product_id, blank_product_id, sku, size, color, price_delta, stock, is_available) VALUES
            (v_seed_prod_id, v_blank_heavy, format('TC-SEED-%s-M', lpad(i::text, 3, '0')), 'M', 'Đen Classic', 0, 100, TRUE),
            (v_seed_prod_id, v_blank_heavy, format('TC-SEED-%s-L', lpad(i::text, 3, '0')), 'L', 'Đen Classic', 0, 100, TRUE);
    END LOOP;

    -- 6. Partners (P3)
    INSERT INTO partners (partner_id, name, code, api_base_url, create_order_path, revoke_path, status_lookup_path, outbound_credential_encrypted, inbound_webhook_secret_encrypted, priority, status) VALUES
        (v_partner_1, 'Xưởng in CoolXPrint (Mock Factory)', 'COOLXPRINT', 'http://localhost:4010', '/api/orders', '/api/orders/{id}/revoke', '/api/orders/{id}', 'enc_demo_token_1', 'whsec_teecraft_demo_secret_1', 1, 'ACTIVE'),
        (v_partner_2, 'Xưởng in Dự phòng InNhanhSG',      'INNHANHSG',  'http://localhost:4011', '/api/orders', '/api/orders/{id}/revoke', '/api/orders/{id}', 'enc_demo_token_2', 'whsec_teecraft_demo_secret_2', 2, 'ACTIVE');

    -- 7. Approvals & Append-only Approval Logs (P3)
    INSERT INTO approvals (approval_id, target_type, design_version_id, reviewer_id, status, checklist_json, reason_code, reason_detail, reviewed_at) VALUES
        (v_app_pub, 'DESIGN_VERSION', v_ver_pub, v_user_reviewer, 'Approved', '{"ip":true,"trademark":true,"publicity":true,"copycat":true,"policy":true}'::jsonb, NULL, NULL, NOW() - INTERVAL '10 days'),
        (v_app_sub, 'DESIGN_VERSION', v_ver_sub, NULL,            'Pending',  NULL, NULL, NULL, NULL),
        (v_app_rej, 'DESIGN_VERSION', v_ver_rej, v_user_reviewer, 'Rejected', '{"ip":true,"trademark":true,"publicity":true,"copycat":true,"policy":false}'::jsonb, 'LOW_PRINT_QUALITY', 'Nét mảnh dễ mất chi tiết khi in DTG.', NOW() - INTERVAL '5 days');

    INSERT INTO approval_logs (approval_id, actor_id, actor_role, action, from_status, to_status, note) VALUES
        (v_app_pub, v_user_designer, 'DESIGNER', 'SUBMITTED', NULL,      'Pending',  'Designer gửi duyệt mẫu Sài Gòn Sau Nửa Đêm'),
        (v_app_pub, v_user_reviewer, 'REVIEWER', 'APPROVED',  'Pending', 'Approved', 'Đạt 5/5 tiêu chí SHTT & kỹ thuật in'),
        (v_app_sub, v_user_designer, 'DESIGNER', 'SUBMITTED', NULL,      'Pending',  'Designer gửi duyệt mẫu Rồng Neon'),
        (v_app_rej, v_user_reviewer, 'REVIEWER', 'REJECTED',  'Pending', 'Rejected', 'Cần tăng độ dày nét vẽ trước khi in');

    -- 8. Orders, Order Items, Payments (P2)
    INSERT INTO orders (order_id, order_code, user_id, shipping_address_ref, shipping_address_snapshot, policy_version, policy_accepted_at, subtotal, shipping_fee, total_amount, status, approval_actor) VALUES
        (v_ord_1, 'TC-2026-1842', v_user_cust1, 'addr-1', '{"recipient":"Nguyễn Minh Anh","phone":"0903421886","address":"128 Nguyễn Trãi, Q5, TP.HCM"}'::jsonb, 'POD-7D-v1', NOW() - INTERVAL '2 days', 658000, 0, 658000, 'Approved',  'SYSTEM'),
        (v_ord_2, 'TC-2026-1839', v_user_cust1, 'addr-1', '{"recipient":"Nguyễn Minh Anh","phone":"0903421886","address":"128 Nguyễn Trãi, Q5, TP.HCM"}'::jsonb, 'POD-7D-v1', NOW() - INTERVAL '10 days', 329000, 30000, 359000, 'Completed', 'SYSTEM');

    INSERT INTO order_items (order_item_id, order_id, variant_id, design_version_id, mockup_id, title_snapshot, sku_snapshot, size_snapshot, color_snapshot, unit_price, quantity, item_source) VALUES
        (v_ord_item_1, v_ord_1, v_var_pub_l, v_ver_pub, v_mok_pub, 'Sài Gòn Sau Nửa Đêm', 'TC-001-BLK-L', 'L', 'Đen Classic', 329000, 2, 'PUBLISHED_CATALOG'),
        (v_ord_item_2, v_ord_2, v_var_pub_l, v_ver_pub, v_mok_pub, 'Sài Gòn Sau Nửa Đêm', 'TC-001-BLK-L', 'L', 'Đen Classic', 329000, 1, 'PUBLISHED_CATALOG');

    INSERT INTO payments (payment_id, order_id, gateway, gateway_txn_id, idempotency_key, amount, status, paid_at) VALUES
        (v_pay_1, v_ord_1, 'VNPAY', 'VNP-2026-1842', 'idem_pay_1842', 658000, 'Success', NOW() - INTERVAL '2 days'),
        (v_pay_2, v_ord_2, 'VNPAY', 'VNP-2026-1839', 'idem_pay_1839', 359000, 'Success', NOW() - INTERVAL '10 days');

    -- 9. Production Orders, Items, History, Webhook Logs (P3)
    INSERT INTO production_orders (production_order_id, order_id, partner_id, partner_order_id, status, retry_count, packed_at) VALUES
        (v_po_1, v_ord_1, v_partner_1, NULL,          'Pending', 0, NULL),
        (v_po_2, v_ord_2, v_partner_1, 'CX-2026-839', 'Packed',  0, NOW() - INTERVAL '9 days');

    INSERT INTO production_items (production_order_id, order_item_id, partner_sku, print_area, print_file_key, size, color, quantity) VALUES
        (v_po_1, v_ord_item_1, 'TC-001-BLK-L', 'FRONT', 'designs/saigon-after-dark-v1.png', 'L', 'Đen Classic', 2),
        (v_po_2, v_ord_item_2, 'TC-001-BLK-L', 'FRONT', 'designs/saigon-after-dark-v1.png', 'L', 'Đen Classic', 1);

    INSERT INTO production_status_history (production_order_id, from_status, to_status, source, note) VALUES
        (v_po_1, NULL,           'Pending',      'SYSTEM',   'Khởi tạo lệnh sản xuất sau Auto-approve'),
        (v_po_2, NULL,           'Pending',      'SYSTEM',   'Khởi tạo lệnh sản xuất'),
        (v_po_2, 'Pending',      'Acknowledged', 'CALLBACK', 'Xưởng CoolXPrint xác nhận tiếp nhận'),
        (v_po_2, 'Acknowledged', 'InProduction', 'CALLBACK', 'Đưa áo vào chuyền in DTG'),
        (v_po_2, 'InProduction', 'Packed',       'CALLBACK', 'Đóng gói hoàn thiện, bàn giao 3PL');

    INSERT INTO webhook_logs (production_order_id, partner_id, direction, event_type, event_id, idempotency_key, request_payload, response_payload, http_status, attempt_no, status) VALUES
        (v_po_2, v_partner_1, 'OUTBOUND', 'CREATE_PRODUCTION_ORDER', 'out_cx_1839', 'idem_po_1839', '{"order_code":"TC-2026-1839"}'::jsonb, '{"partner_order_id":"CX-2026-839"}'::jsonb, 200, 1, 'Success'),
        (v_po_2, v_partner_1, 'INBOUND',  'partner.status.packed',   'in_cx_1839_p', NULL, '{"status":"Packed"}'::jsonb, '{"accepted":true}'::jsonb, 200, 1, 'Success');

    -- 10. Shipments, Tracking, Returns, Refunds, Escrow T+7 Ledger, Payouts & Settlements (P4)
    INSERT INTO shipments (shipment_id, order_id, production_order_id, carrier_code, tracking_number, status, failed_attempts, insured_value, shipped_at, delivered_at) VALUES
        (v_ship_2, v_ord_2, v_po_2, 'MOCK_3PL', 'TC3PL-20261839', 'Delivered', 0, 359000, NOW() - INTERVAL '9 days', NOW() - INTERVAL '8 days');

    INSERT INTO tracking_history (shipment_id, from_status, to_status, source, event_id, location, description) VALUES
        (v_ship_2, NULL,        'Created',   'SYSTEM',      'th_1839_1', 'Kho CoolXPrint Q.Tân Bình', 'Tạo vận đơn 3PL thành công'),
        (v_ship_2, 'Created',   'PickedUp',  '3PL_WEBHOOK', 'th_1839_2', 'Kho CoolXPrint Q.Tân Bình', 'Bưu tá đã lấy hàng tại xưởng'),
        (v_ship_2, 'PickedUp',  'Delivered', '3PL_WEBHOOK', 'th_1839_3', 'Quận 5, TP.HCM',           'Giao hàng thành công cho Nguyễn Minh Anh');

    INSERT INTO return_requests (return_request_id, order_id, order_item_id, customer_id, reviewer_id, reason_code, reason_detail, resolution_type, fault_party, status, reviewed_at, closed_at) VALUES
        (v_ret_2, v_ord_2, v_ord_item_2, v_user_cust1, v_user_ops, 'PRINT_DEFECT', 'Hình in bị lệch nhẹ góc dưới.', 'REFUND', 'FACTORY', 'Closed', NOW() - INTERVAL '7 days', NOW() - INTERVAL '7 days');

    INSERT INTO return_evidences (return_request_id, file_key, media_type, mime_type, file_size_bytes, caption) VALUES
        (v_ret_2, 'returns/tc-2026-1839-evidence.jpg', 'IMAGE', 'image/jpeg', 1420000, 'Ảnh chụp mặt trước áo tại vị trí lệch in');

    INSERT INTO refunds (refund_id, return_request_id, order_id, payment_id, refund_source, gateway, idempotency_key, refund_type, amount, status, gateway_refund_txn_id, processed_by, completed_at) VALUES
        (v_ref_2, v_ret_2, v_ord_2, v_pay_2, 'RETURN_REQUEST', 'VNPAY', 'REF-1839-01', 'PARTIAL', 100000, 'Succeeded', 'VNPREF-1839', v_user_ops, NOW() - INTERVAL '7 days');

    INSERT INTO financial_ledger_entries (order_id, party_type, party_id, entry_type, direction, amount, hold_until, settlement_status, fault_party, note) VALUES
        (v_ord_2, 'PLATFORM', NULL,            'ORDER_REVENUE',    'CREDIT', 359000, NULL,                         'SETTLED',   NULL,      'Doanh thu đơn TC-2026-1839'),
        (v_ord_2, 'FACTORY',  v_partner_1,     'FACTORY_COST',     'CREDIT', 140000, NULL,                         'AVAILABLE', NULL,      'Chi phí in xưởng CoolXPrint'),
        (v_ord_2, 'CARRIER',  NULL,            'CARRIER_FEE',      'CREDIT',  30000, NULL,                         'AVAILABLE', NULL,      'Cước vận chuyển 3PL'),
        (v_ord_2, 'DESIGNER', v_designer_prof, 'DESIGNER_ROYALTY', 'CREDIT',  45000, NOW() - INTERVAL '1 day',     'ON_HOLD',   NULL,      'Hoa hồng Designer giữ Escrow T+7'),
        (v_ord_2, 'FACTORY',  v_partner_1,     'FACTORY_CLAWBACK', 'DEBIT',  100000, NULL,                         'AVAILABLE', 'FACTORY', 'Cấn trừ lỗi in đơn TC-2026-1839');

    INSERT INTO designer_payouts (designer_profile_id, period_month, gross_royalty, clawback_amount, net_amount, min_threshold, status, note) VALUES
        (v_designer_prof, '2026-12', 450000, 0, 450000, 200000, 'Pending', 'Kỳ chi trả tháng 12/2026');

    INSERT INTO partner_settlements (partner_type, partner_id, partner_code, period_start, period_end, gross_payable, debit_note_clawback, carrier_claim_recovered, net_payable, status, approved_by, note) VALUES
        ('FACTORY', v_partner_1, 'COOLXPRINT', DATE '2026-12-01', DATE '2026-12-15', 1400000, 100000, 0, 1300000, 'Reconciling', v_user_ops, 'Kỳ đối soát nửa đầu tháng 12/2026');
END $$;
