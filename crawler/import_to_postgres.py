"""
Import 500 san pham POD da cao tu TeeFury vao PostgreSQL cua TeeCraft (38 bang).
Tao file SQL chuan UTF-8 (crawler/output/import_500_teefury.sql) de nap an toan qua psql.
"""
import hashlib
import json
import uuid
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
JSON_PATH = BASE_DIR / "output" / "teecraft_500_products.json"
SQL_PATH = BASE_DIR / "output" / "import_500_teefury.sql"

CATEGORIES_META = [
    ("50000000-0000-4000-8000-000000000001", "Anime & Manga", "anime-manga"),
    ("50000000-0000-4000-8000-000000000002", "Gaming & Pop Culture", "gaming-pop-culture"),
    ("50000000-0000-4000-8000-000000000003", "Phim ảnh & Văn hóa đại chúng", "phim-anh-van-hoa"),
    ("50000000-0000-4000-8000-000000000004", "Nghệ thuật & Minh họa", "nghe-thuat-minh-hoa"),
    ("50000000-0000-4000-8000-000000000005", "Hoài cổ & Retro", "hoai-co-retro"),
    ("50000000-0000-4000-8000-000000000006", "Thiên nhiên & Động vật", "thien-nhien-dong-vat"),
]
CAT_UUID_BY_NAME = {name: cid for cid, name, _ in CATEGORIES_META}

COLORS = [
    ("Đen Classic", "BLK"),
    ("Xanh Navy", "NVY"),
    ("Trắng Tinh", "WHT"),
    ("Xám Heather", "GRY"),
    ("Xanh Rừng", "GRN"),
]
SIZES = ["S", "M", "L", "XL", "2XL", "3XL"]

DESIGNER_ROLE_ID = "10000000-0000-4000-8000-000000000002"
DEFAULT_BLANK_ID = "40000000-0000-4000-8000-000000000001"


def sql_str(val: str) -> str:
    return "'" + val.replace("'", "''") + "'"


def det_uuid(namespace: str, key: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"teecraft:{namespace}:{key}"))


def main():
    items = json.loads(JSON_PATH.read_text(encoding="utf-8"))
    lines: list[str] = [
        "-- Auto-generated 500 real TeeFury POD products import (UTF-8)",
        "BEGIN;",
        "",
        "-- 1. Cap nhat 6 danh muc sang Phuong an 2",
    ]
    for cid, cname, cslug in CATEGORIES_META:
        lines.append(
            f"UPDATE categories SET name = {sql_str(cname)}, slug = {sql_str(cslug)} WHERE category_id = '{cid}'::uuid;"
        )

    lines.extend([
        "",
        "-- 2. An/luu tru 500 san pham seed tuong trung cu (ton trong trigger bat bien design_versions NFR-07)",
        "UPDATE products SET status = 'TakenDown' WHERE product_id = '73000000-0000-4000-8000-000000000001'::uuid;",
        "DELETE FROM product_variants WHERE product_id IN (SELECT p.product_id FROM products p JOIN designs d ON d.design_id = p.design_id WHERE d.source_type = 'SEED_IMPORT');",
        "DELETE FROM products WHERE design_id IN (SELECT design_id FROM designs WHERE source_type = 'SEED_IMPORT');",
        "DELETE FROM mockups WHERE version_id IN (SELECT dv.version_id FROM design_versions dv JOIN designs d ON d.design_id = dv.design_id WHERE d.source_type = 'SEED_IMPORT');",
        "UPDATE designs SET status = 'Draft' WHERE source_type = 'SEED_IMPORT' AND status = 'Published';",
        "",
        "-- 3. Tao ho so tac gia (users + designer_profiles) cho tung hoa si TeeFury",
    ])

    artists_seen: dict[str, str] = {}
    for item in items:
        artist = item["artist"].strip() or "TeeFury Artist"
        if artist not in artists_seen:
            uid = det_uuid("artist-user", artist.lower())
            dpid = det_uuid("artist-profile", artist.lower())
            email_slug = hashlib.md5(artist.lower().encode("utf-8")).hexdigest()[:10]
            email = f"artist.{email_slug}@teecraft.vn"
            artists_seen[artist] = dpid
            lines.append(
                f"INSERT INTO users (user_id, role_id, email, full_name, password_hash, consent_nd13_at, status) "
                f"VALUES ('{uid}'::uuid, '{DESIGNER_ROLE_ID}'::uuid, {sql_str(email)}, {sql_str(artist[:140])}, "
                f"'$2b$10$teecraftdemoplaceholderhash000000000000099', NOW(), 'ACTIVE') ON CONFLICT (email) DO NOTHING;"
            )
            lines.append(
                f"INSERT INTO designer_profiles (designer_profile_id, user_id, display_name, bio, status) "
                f"VALUES ('{dpid}'::uuid, '{uid}'::uuid, {sql_str(artist[:140])}, "
                f"{sql_str('Họa sĩ độc lập trên TeeFury — bộ sưu tập áo thun POD.')}, 'ACTIVE') "
                f"ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name;"
            )

    lines.extend(["", "-- 4. Nap 500 thiet ke, phien ban, mockup, san pham & bien the (dong gia size 0d)"])
    for idx, item in enumerate(items, 1):
        sku = item["sku"]
        title = item["title"][:180]
        artist = item["artist"].strip() or "TeeFury Artist"
        dpid = artists_seen[artist]
        cat_id = CAT_UUID_BY_NAME[item["category"]]
        desc = item["description"]
        price = int(item["base_price"])
        img_url = item["image_url"]
        src_url = item["source_url"]

        des_id = det_uuid("design", sku)
        ver_id = det_uuid("version", sku)
        mok_id = det_uuid("mockup", sku)
        prod_id = det_uuid("product", sku)
        fhash = hashlib.sha256(src_url.encode("utf-8")).hexdigest()

        lines.append(
            f"INSERT INTO designs (design_id, designer_id, category_id, title, description, base_price, source_type, source_url, license, status, published_at) "
            f"VALUES ('{des_id}'::uuid, '{dpid}'::uuid, '{cat_id}'::uuid, {sql_str(title)}, {sql_str(desc)}, {price}, 'SEED_IMPORT', {sql_str(src_url)}, 'TeeFury Academic Crawl Reference', 'Published', NOW() - INTERVAL '{idx} minutes') "
            f"ON CONFLICT (design_id) DO UPDATE SET category_id = EXCLUDED.category_id, title = EXCLUDED.title, description = EXCLUDED.description, base_price = EXCLUDED.base_price, status = 'Published';"
        )
        lines.append(
            f"INSERT INTO design_versions (version_id, design_id, version_no, file_key, file_hash, file_format, file_size_bytes, width_px, height_px, dpi) "
            f"VALUES ('{ver_id}'::uuid, '{des_id}'::uuid, 1, {sql_str(img_url)}, '{fhash}', 'PNG', 4194304, 3000, 3600, 300) "
            f"ON CONFLICT (version_id) DO NOTHING;"
        )
        lines.append(f"UPDATE designs SET current_version_id = '{ver_id}'::uuid WHERE design_id = '{des_id}'::uuid;")
        color_images = item.get("color_images") or {item.get("primary_color", "Đen Classic"): img_url}
        primary_color = item.get("primary_color") or next(iter(color_images.keys()), "Đen Classic")
        lines.append(
            f"INSERT INTO mockups (mockup_id, version_id, blank_product_id, image_key, placement, color, is_primary) "
            f"VALUES ('{mok_id}'::uuid, '{ver_id}'::uuid, '{DEFAULT_BLANK_ID}'::uuid, {sql_str(color_images.get(primary_color, img_url))}, 'FRONT', {sql_str(primary_color)}, TRUE) "
            f"ON CONFLICT (mockup_id) DO UPDATE SET image_key = EXCLUDED.image_key, color = EXCLUDED.color, is_primary = TRUE;"
        )
        for c_key, c_img in color_images.items():
            if c_key == primary_color:
                continue
            extra_mok_id = det_uuid("mockup", f"{sku}:{c_key}")
            lines.append(
                f"INSERT INTO mockups (mockup_id, version_id, blank_product_id, image_key, placement, color, is_primary) "
                f"VALUES ('{extra_mok_id}'::uuid, '{ver_id}'::uuid, '{DEFAULT_BLANK_ID}'::uuid, {sql_str(c_img)}, 'FRONT', {sql_str(c_key)}, FALSE) "
                f"ON CONFLICT (mockup_id) DO UPDATE SET image_key = EXCLUDED.image_key;"
            )
        lines.append(
            f"INSERT INTO products (product_id, design_id, design_version_id, mockup_id, blank_product_id, title, base_price, status, published_at) "
            f"VALUES ('{prod_id}'::uuid, '{des_id}'::uuid, '{ver_id}'::uuid, '{mok_id}'::uuid, '{DEFAULT_BLANK_ID}'::uuid, {sql_str(title)}, {price}, 'Published', NOW() - INTERVAL '{idx} minutes') "
            f"ON CONFLICT (product_id) DO UPDATE SET status = 'Published', mockup_id = EXCLUDED.mockup_id;"
        )
        for c_name, c_code in COLORS:
            for sz in SIZES:
                v_sku = f"{sku}-{c_code}-{sz}"
                lines.append(
                    f"INSERT INTO product_variants (product_id, blank_product_id, sku, size, color, price_delta, stock, is_available) "
                    f"VALUES ('{prod_id}'::uuid, '{DEFAULT_BLANK_ID}'::uuid, {sql_str(v_sku)}, '{sz}', {sql_str(c_name)}, 0, 100, TRUE) "
                    f"ON CONFLICT (product_id, size, color) DO NOTHING;"
                )

    lines.extend(["", "COMMIT;", ""])
    SQL_PATH.write_text("\n".join(lines), encoding="utf-8")
    print(f"GENERATED_SQL: {SQL_PATH} | products={len(items)} | artists={len(artists_seen)}")


if __name__ == "__main__":
    main()
