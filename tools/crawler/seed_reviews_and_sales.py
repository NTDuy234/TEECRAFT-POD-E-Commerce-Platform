import os
import random
import subprocess
import uuid

SEED_CUSTOMERS = [
    ("c0000000-0000-4000-8000-000000000101", "khach1@teecraft.vn", "Trần Quốc Bảo"),
    ("c0000000-0000-4000-8000-000000000102", "khach2@teecraft.vn", "Lê Thảo Vy"),
    ("c0000000-0000-4000-8000-000000000103", "khach3@teecraft.vn", "Phạm Minh Khôi"),
    ("c0000000-0000-4000-8000-000000000104", "khach4@teecraft.vn", "Nguyễn Ngọc Hân"),
    ("c0000000-0000-4000-8000-000000000105", "khach5@teecraft.vn", "Đặng Gia Huy"),
    ("c0000000-0000-4000-8000-000000000106", "khach6@teecraft.vn", "Võ Khánh Linh"),
    ("c0000000-0000-4000-8000-000000000107", "khach7@teecraft.vn", "Bùi Đức Thịnh"),
    ("c0000000-0000-4000-8000-000000000108", "khach8@teecraft.vn", "Hoàng Mai Phương"),
    ("c0000000-0000-4000-8000-000000000109", "khach9@teecraft.vn", "Đỗ Tuấn Kiệt"),
    ("c0000000-0000-4000-8000-000000000110", "khach10@teecraft.vn", "Ngô Bảo Trân"),
]

REVIEW_COMMENTS_5 = [
    "Vải cotton dày dặn, mặc rất mát và đứng phom. Hình in sắc nét ngoài đời còn đẹp hơn ảnh.",
    "Đóng gói cẩn thận, giao nhanh đúng hẹn. Hình in thấm vào vải không bị cộm hay bong tróc khi giặt.",
    "Màu áo lên chuẩn, chọn đúng size bảng hướng dẫn là mặc vừa in thoải mái.",
    "Mua lần thứ hai ở TeeCraft rồi, lần nào cũng ưng chất vải và đường may cổ áo chắc chắn.",
    "Áo in theo yêu cầu nhưng làm rất nhanh, 3 ngày đã nhận được hàng ở TP.HCM.",
    "Hình vẽ của tác giả siêu nét, màu sắc rực rỡ trên nền áo tối, rất đáng tiền.",
    "Giặt máy hai lần rồi mà màu vẫn tươi nguyên, cổ áo không bị bai dão.",
    "Tặng bạn mà bạn thích mê luôn, chất vải mịn mặc cả ngày không bị bí.",
    "Đường kim mũi chỉ gọn gàng, hình in cân đối đúng giữa ngực, sẽ tiếp tục ủng hộ.",
    "Màu đen lì rất sang, họa tiết nổi bật mà không bị bóng nhựa.",
    "Giao hàng nhanh, shipper nhiệt tình, mở gói thấy áo thơm tho và gấp ngay ngắn.",
    "Form Unisex rộng vừa phải, mặc đi học hay đi chơi đều hợp.",
]

REVIEW_COMMENTS_4 = [
    "Áo đẹp, hình in sắc nét, giao hàng hơi chậm một ngày nhưng chất lượng rất ổn.",
    "Vải mặc thoáng mát, màu in đẹp. Nếu thêm nhiều màu sáng nữa mình sẽ mua thêm.",
    "Chất lượng tốt trong tầm giá, đường may chắc chắn, bảng size chuẩn theo cân nặng.",
    "Hình in đẹp đúng như mô tả, mặc vừa vặn thoải mái.",
]

NS = uuid.UUID("77777777-8888-4999-aaaa-bbbbbbbbbbbb")


def sql_str(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


def main():
    rng = random.Random(20261219)

    query_products = (
        "SELECT DISTINCT ON (p.product_id) "
        "p.product_id, p.design_version_id, p.mockup_id, pv.variant_id, "
        "pv.sku, pv.size, pv.color, p.title, p.base_price::int "
        "FROM products p "
        "JOIN product_variants pv ON pv.product_id = p.product_id "
        "WHERE p.status = 'Published' "
        "ORDER BY p.product_id, pv.is_available DESC, pv.size;"
    )
    out = subprocess.check_output(
        [
            "docker", "exec", "teecraft-postgres",
            "psql", "-U", "teecraft", "-d", "teecraft_db", "-t", "-A", "-F", "\t",
            "-c", query_products,
        ],
        encoding="utf-8",
    )
    products = []
    for line in out.splitlines():
        if not line.strip():
            continue
        parts = line.split("\t")
        if len(parts) >= 9:
            products.append(parts)

    print(f"Found {len(products)} Published products to seed.")

    sql_lines = [
        "BEGIN;",
        "DO $$ DECLARE v_role_id uuid; BEGIN "
        "SELECT role_id INTO v_role_id FROM roles WHERE code = 'CUSTOMER' LIMIT 1;",
    ]
    for uid, email, name in SEED_CUSTOMERS:
        sql_lines.append(
            f"INSERT INTO users (user_id, role_id, email, full_name, password_hash, consent_nd13_at, email_verified_at, status) "
            f"VALUES ('{uid}'::uuid, v_role_id, {sql_str(email)}, {sql_str(name)}, "
            f"'$2b$10$teecraftdemoplaceholderhashvaluenotforprod', NOW() - INTERVAL '90 days', NOW() - INTERVAL '90 days', 'ACTIVE') "
            f"ON CONFLICT (email) DO NOTHING;"
        )
    sql_lines.append("END $$;")

    # Ensure we resolve actual user_ids in case emails already existed
    sql_lines.append(
        "CREATE TEMP TABLE _seed_custs (idx int, uid uuid); "
        "INSERT INTO _seed_custs (idx, uid) "
        "SELECT row_number() OVER (ORDER BY email) - 1, user_id FROM users WHERE email LIKE 'khach%@teecraft.vn';"
    )

    total_orders = 0
    total_reviews = 0

    for p_idx, row in enumerate(products):
        prod_id, dv_id, mockup_id, var_id, sku, size, color, title, base_price_str = row
        price = max(199000, int(base_price_str))

        # Featured top products get higher sales count, others get 6-45
        num_orders = 2 if p_idx < 40 else 1
        chosen_custs = rng.sample(range(len(SEED_CUSTOMERS)), k=rng.randint(3, 6))

        first_order_id = None
        for o_i in range(num_orders):
            cust_idx = chosen_custs[o_i % len(chosen_custs)]
            order_id = str(uuid.uuid5(NS, f"order:{prod_id}:{o_i}"))
            if first_order_id is None:
                first_order_id = order_id
            order_item_id = str(uuid.uuid5(NS, f"item:{prod_id}:{o_i}"))
            order_code = f"TC-HIST-{p_idx:04d}-{o_i}"
            qty = rng.randint(15, 65) if p_idx < 30 else rng.randint(4, 24)
            subtotal = price * qty
            days_ago = rng.randint(5, 85)
            snap = '{"recipient":"Khách hàng TeeCraft","city":"TP. Hồ Chí Minh","district":"Quận 1"}'

            sql_lines.append(
                f"INSERT INTO orders (order_id, order_code, user_id, shipping_address_ref, shipping_address_snapshot, "
                f"policy_version, policy_accepted_at, subtotal, shipping_fee, total_amount, status, approval_actor, created_at, updated_at) "
                f"SELECT '{order_id}'::uuid, '{order_code}', uid, 'ADDR-HIST', '{snap}'::jsonb, "
                f"'v2.0', NOW() - INTERVAL '{days_ago} days', {subtotal}, 0, {subtotal}, 'Completed', 'AUTO_APPROVE', "
                f"NOW() - INTERVAL '{days_ago} days', NOW() - INTERVAL '{days_ago} days' "
                f"FROM _seed_custs WHERE idx = {cust_idx} ON CONFLICT (order_code) DO NOTHING;"
            )
            sql_lines.append(
                f"INSERT INTO order_items (order_item_id, order_id, variant_id, design_version_id, mockup_id, "
                f"title_snapshot, sku_snapshot, size_snapshot, color_snapshot, unit_price, quantity, item_source) "
                f"VALUES ('{order_item_id}'::uuid, '{order_id}'::uuid, '{var_id}'::uuid, '{dv_id}'::uuid, '{mockup_id}'::uuid, "
                f"{sql_str(title)}, {sql_str(sku)}, {sql_str(size)}, {sql_str(color)}, {price}, {qty}, 'PUBLISHED_CATALOG') "
                f"ON CONFLICT (order_item_id) DO NOTHING;"
            )
            total_orders += 1

        # Seed 2-5 unique verified reviews per product
        rev_count = rng.randint(3, 6) if p_idx < 40 else rng.randint(2, 4)
        rev_custs = rng.sample(range(len(SEED_CUSTOMERS)), k=rev_count)
        for r_i, cust_idx in enumerate(rev_custs):
            rev_id = str(uuid.uuid5(NS, f"rev:{prod_id}:{cust_idx}"))
            rating = 4 if rng.random() < 0.16 else 5
            comment = rng.choice(REVIEW_COMMENTS_5 if rating == 5 else REVIEW_COMMENTS_4)
            days_ago = rng.randint(2, 60)
            sql_lines.append(
                f"INSERT INTO product_reviews (review_id, product_id, user_id, order_id, rating, comment, verified_purchase, created_at, updated_at) "
                f"SELECT '{rev_id}'::uuid, '{prod_id}'::uuid, uid, '{first_order_id}'::uuid, {rating}, {sql_str(comment)}, TRUE, "
                f"NOW() - INTERVAL '{days_ago} days', NOW() - INTERVAL '{days_ago} days' "
                f"FROM _seed_custs WHERE idx = {cust_idx} ON CONFLICT (product_id, user_id) DO NOTHING;"
            )
            total_reviews += 1

    sql_lines.append("COMMIT;")
    sql_path = os.path.join("crawler", "output", "seed_reviews_sales.sql")
    os.makedirs(os.path.dirname(sql_path), exist_ok=True)
    with open(sql_path, "w", encoding="utf-8") as f:
        f.write("\n".join(sql_lines))

    subprocess.check_call(["docker", "cp", sql_path, "teecraft-postgres:/tmp/seed_reviews_sales.sql"])
    subprocess.check_call(
        [
            "docker", "exec", "teecraft-postgres",
            "psql", "-U", "teecraft", "-d", "teecraft_db", "-v", "ON_ERROR_STOP=1", "-f", "/tmp/seed_reviews_sales.sql",
        ]
    )
    os.remove(sql_path)
    print(f"DONE: Seeded {total_orders} historical orders and {total_reviews} product reviews.")


if __name__ == "__main__":
    main()
