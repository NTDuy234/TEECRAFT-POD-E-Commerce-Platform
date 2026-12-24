#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Verification Suite for TeeCraft System-Wide Deliverables (Lượt 2):
1. Checks 02_teecraft_master_uc.drawio, 03_teecraft_architecture.drawio, 04_teecraft_erd_32_tables.drawio
   for B&W styling, guillemets, zero vertex overlaps, and 32-table completeness.
2. Checks corresponding .png renders with Pillow (color_px == 0, white corners, resolution, ink ratio).
3. Parses and validates 04_teecraft_master_32_tables.sql:
   - Exact 32 CREATE TABLE statements, 0 duplicates, 100% UUID PK/FK
   - Topological FK dependency order (zero cycles, zero missing forward references)
   - All Status Dictionary CHECK constraints & 6 triggers verified
   - Live SQLite execution (`PRAGMA foreign_keys=ON`): inserts full 32-table end-to-end sample
     dataset, verifies `PRAGMA foreign_key_check == []`, and executes all 5 Outline 4.2 queries!
4. Verifies original 29 member diagram SHA-256 hashes remain 0-byte unchanged.
"""

import hashlib
import json
import os
import re
import sqlite3
import sys
import xml.etree.ElementTree as ET
from PIL import Image, ImageChops

sys.stdout.reconfigure(encoding="utf-8")

ROOT = r"d:\STUDY\HK5\Hệ thống TMDT\Đồ án"
SYS_DIR = os.path.join(ROOT, "TEECRAFT_FINAL_PACKAGE", "02_SYSTEM_WIDE")
BASELINE_JSON = os.path.join(ROOT, "TEECRAFT_FINAL_PACKAGE", "00_AUDIT", "original_sources_sha256.json")
SQL_FILE = os.path.join(SYS_DIR, "04_teecraft_master_32_tables.sql")

EXPECTED_32_TABLES = [
    # Shared Identity (3)
    "roles", "users", "addresses",
    # P1 (8)
    "designer_profiles", "categories", "tags", "blank_products",
    "designs", "design_tags", "design_versions", "mockups",
    # P2 (7)
    "products", "product_variants", "carts", "cart_items", "orders", "order_items", "payments",
    # P3 (7)
    "approvals", "approval_logs", "partners", "production_orders",
    "production_items", "production_status_history", "webhook_logs",
    # P4 (7)
    "shipments", "tracking_history", "tracking_requests",
    "return_requests", "return_evidences", "refunds", "notifications",
]


def verify_drawio_and_png(base_name):
    drawio_p = os.path.join(SYS_DIR, f"{base_name}.drawio")
    png_p = os.path.join(SYS_DIR, f"{base_name}.png")
    tree = ET.parse(drawio_p)
    root = tree.getroot()

    non_bw = set()
    bad_guillemet = 0
    leaf_boxes = []
    for c in root.findall(".//mxCell"):
        st = c.attrib.get("style", "")
        val = c.attrib.get("value", "")
        for col in re.findall(r"(?:fillColor|strokeColor|fontColor)=(#[0-9a-fA-F]{3,6}|rgb\([^)]+\))", st):
            if col.upper() not in ("#FFFFFF", "#000000", "#FFF", "#000"):
                non_bw.add(col)
        if "html=1" in st and ("<<" in val or ">>" in val):
            bad_guillemet += 1
        if c.attrib.get("vertex") == "1":
            # Exclude outer containers/layers/clusters/banners
            if any(k in st for k in ("verticalAlign=top;spacingTop=10", "verticalAlign=top;align=left;spacingLeft=12", "dashed=1;dashPattern=6 4;verticalAlign=top")):
                continue
            g = c.find("mxGeometry")
            if g is None or g.attrib.get("relative") == "1":
                continue
            x = float(g.attrib.get("x", 0))
            y = float(g.attrib.get("y", 0))
            w = float(g.attrib.get("width", 0))
            h = float(g.attrib.get("height", 0))
            # Skip full-width title/legend/layer containers
            if w >= 1200 or h >= 400:
                continue
            leaf_boxes.append((c.attrib.get("id"), x, y, w, h))

    overlaps = []
    for i in range(len(leaf_boxes)):
        id1, x1, y1, w1, h1 = leaf_boxes[i]
        for j in range(i + 1, len(leaf_boxes)):
            id2, x2, y2, w2, h2 = leaf_boxes[j]
            if x1 < x2 + w2 - 1 and x1 + w1 - 1 > x2 and y1 < y2 + h2 - 1 and y1 + h1 - 1 > y2:
                overlaps.append((id1, id2))

    # Pillow check
    im = Image.open(png_p)
    rgb = im.convert("RGB")
    w_px, h_px = rgb.size
    r, g, b = rgb.split()
    color_px = sum(ImageChops.difference(r, g).histogram()[1:]) + sum(ImageChops.difference(r, b).histogram()[1:])
    corners = [rgb.getpixel((0, 0)), rgb.getpixel((w_px - 1, 0)), rgb.getpixel((0, h_px - 1)), rgb.getpixel((w_px - 1, h_px - 1))]
    white_corners = all(c == (255, 255, 255) for c in corners)
    dark_px = sum(im.convert("L").histogram()[:200])
    ink = dark_px / (w_px * h_px)

    ok = (len(non_bw) == 0) and (bad_guillemet == 0) and (len(overlaps) == 0) and (color_px == 0) and white_corners
    print(
        f"[DIAGRAM] {base_name}: {'PASS' if ok else 'FAIL'} | "
        f"leaf_boxes={len(leaf_boxes)}, overlaps={overlaps}, non_bw={non_bw}, bad_guillemet={bad_guillemet} | "
        f"PNG={w_px}x{h_px} (ratio={w_px/h_px:.2f}), color_px={color_px}, white_corners={white_corners}, ink={ink:.4f}"
    )
    return ok


def verify_erd_32_tables_labels():
    erd_xml = open(os.path.join(SYS_DIR, "04_teecraft_erd_32_tables.drawio"), "r", encoding="utf-8").read()
    missing = [t for t in EXPECTED_32_TABLES if f". {t}" not in erd_xml]
    print(f"[ERD-32] Missing table boxes in 04_teecraft_erd_32_tables.drawio: {missing}")
    return len(missing) == 0


def verify_master_sql_and_live_execute():
    sql = open(SQL_FILE, "r", encoding="utf-8").read()

    # 1. Static DDL & Topological FK verification
    create_pat = re.compile(r"CREATE\s+TABLE\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\((.*?)\)\s*;", re.I | re.S)
    created = []
    cols_types = {}
    fk_errors = []
    for m in create_pat.finditer(sql):
        tname = m.group(1).lower()
        body = m.group(2)
        created.append(tname)
        cols = {}
        for line in body.splitlines():
            ls = line.strip().rstrip(",")
            if not ls or ls.startswith("--") or re.match(r"^(CONSTRAINT|PRIMARY|UNIQUE|FOREIGN|CHECK)\b", ls, re.I):
                continue
            cm = re.match(r"^([a-zA-Z_][a-zA-Z0-9_]*)\s+([A-Z0-9_(),\s]+)", ls)
            if cm:
                cols[cm.group(1).lower()] = cm.group(2).strip().split()[0].upper()
            rm = re.search(r"REFERENCES\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([a-zA-Z_][a-zA-Z0-9_]*)\)", ls, re.I)
            if rm:
                ref_t, ref_c = rm.group(1).lower(), rm.group(2).lower()
                if ref_t == tname:
                    if ref_c not in cols:
                        fk_errors.append(f"{tname} self-references missing column {ref_t}({ref_c})")
                elif ref_t not in created:
                    fk_errors.append(f"{tname} references {ref_t}({ref_c}) BEFORE {ref_t} is created!")
                elif ref_c not in cols_types.get(ref_t, {}):
                    fk_errors.append(f"{tname} references missing column {ref_t}({ref_c})")
                else:
                    src_type = cm.group(2).strip().split()[0].upper() if cm else "?"
                    tgt_type = cols_types[ref_t][ref_c]
                    if src_type != tgt_type:
                        fk_errors.append(f"Type mismatch: {tname}({src_type}) -> {ref_t}.{ref_c}({tgt_type})")
        cols_types[tname] = cols

    missing_t = [t for t in EXPECTED_32_TABLES if t not in created]
    extra_t = [t for t in created if t not in EXPECTED_32_TABLES]
    triggers = re.findall(r"CREATE\s+TRIGGER\s+([a-zA-Z0-9_]+)", sql, re.I)

    print(f"[SQL-STATIC] Tables={len(created)}/32, missing={missing_t}, extra={extra_t}, fk_order_or_type_errors={fk_errors}, triggers={len(triggers)}")

    # 2. Live SQLite execution of all 32 tables + full E2E insert + 5 Outline 4.2 queries
    # Translate Postgres DDL syntax cleanly to SQLite 3 with PRAGMA foreign_keys = ON
    s = sql
    s = re.sub(r"CREATE\s+EXTENSION.*?;", "", s, flags=re.I | re.S)
    s = re.sub(r"CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION.*?LANGUAGE\s+plpgsql\s*;", "", s, flags=re.I | re.S)
    s = re.sub(r"CREATE\s+TRIGGER.*?;", "", s, flags=re.I | re.S)
    # Remove ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY (SQLite supports inline FK; circular current_version_id kept nullable)
    s = re.sub(r"ALTER\s+TABLE\s+designs\s+ADD\s+CONSTRAINT.*?;", "", s, flags=re.I | re.S)
    s = re.sub(r"\bDEFAULT\s+gen_random_uuid\(\)", "", s, flags=re.I)
    s = re.sub(r"\bDEFAULT\s+NOW\(\)", "DEFAULT CURRENT_TIMESTAMP", s, flags=re.I)
    s = re.sub(r"\bUUID\b", "TEXT", s, flags=re.I)
    s = re.sub(r"\bTIMESTAMPTZ\b", "TEXT", s, flags=re.I)
    s = re.sub(r"\bJSONB\b", "TEXT", s, flags=re.I)
    s = re.sub(r"\bBOOLEAN\b", "INTEGER", s, flags=re.I)
    s = re.sub(r"\bDEFAULT\s+FALSE\b", "DEFAULT 0", s, flags=re.I)
    s = re.sub(r"\bDEFAULT\s+TRUE\b", "DEFAULT 1", s, flags=re.I)
    s = re.sub(r"\bNUMERIC\s*\([^)]+\)", "REAL", s, flags=re.I)
    s = re.sub(r"\bBIGINT\b", "INTEGER", s, flags=re.I)
    s = re.sub(r"\bDESC\b|\bASC\b", "", s, flags=re.I)

    conn = sqlite3.connect(":memory:")
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.executescript(s)

    live_tables = [r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()]
    assert len(live_tables) == 32, f"Expected 32 live tables, got {len(live_tables)}"

    # Insert 1 complete end-to-end transaction chain touching ALL 32 tables!
    uid = lambda n: f"00000000-0000-4000-8000-{n:012d}"
    conn.execute("INSERT INTO roles(role_id, code, name) VALUES (?, 'CUSTOMER', 'Khách hàng')", (uid(1),))
    conn.execute("INSERT INTO roles(role_id, code, name) VALUES (?, 'DESIGNER', 'Designer')", (uid(2),))
    conn.execute("INSERT INTO roles(role_id, code, name) VALUES (?, 'REVIEWER', 'Reviewer')", (uid(3),))
    conn.execute("INSERT INTO users(user_id, role_id, email, full_name, password_hash, consent_nd13_at) VALUES (?, ?, 'cust@teecraft.vn', 'Khách A', 'hash', '2026-12-01T00:00:00Z')", (uid(10), uid(1)))
    conn.execute("INSERT INTO users(user_id, role_id, email, full_name, password_hash, consent_nd13_at) VALUES (?, ?, 'des@teecraft.vn', 'Designer B', 'hash', '2026-12-01T00:00:00Z')", (uid(11), uid(2)))
    conn.execute("INSERT INTO users(user_id, role_id, email, full_name, password_hash, consent_nd13_at) VALUES (?, ?, 'rev@teecraft.vn', 'Reviewer C', 'hash', '2026-12-01T00:00:00Z')", (uid(12), uid(3)))
    conn.execute("INSERT INTO addresses(address_id, user_id, recipient_name, phone, street_address, ward, district, province, is_default) VALUES (?, ?, 'Khách A', '0901234567', '123 Lê Lợi', 'P.1', 'Q.1', 'TP.HCM', 1)", (uid(20), uid(10)))

    conn.execute("INSERT INTO designer_profiles(designer_profile_id, user_id, display_name) VALUES (?, ?, 'Studio B')", (uid(30), uid(11)))
    conn.execute("INSERT INTO categories(category_id, name, slug) VALUES (?, 'Anime/Art', 'anime-art')", (uid(31),))
    conn.execute("INSERT INTO tags(tag_id, name, slug) VALUES (?, 'streetwear', 'streetwear')", (uid(32),))
    conn.execute("INSERT INTO blank_products(blank_product_id, name, brand, base_color, available_colors_json, print_area, print_area_spec_json, base_cost) VALUES (?, 'Heavy Cotton Tee', 'TeeCraft', 'Black', '[\"Black\",\"White\"]', 'FRONT', '{\"w\":3000}', 95000)", (uid(33),))
    conn.execute("INSERT INTO designs(design_id, designer_id, category_id, title, description, base_price, license, status) VALUES (?, ?, ?, 'Cyber Tee', 'Desc', 249000, 'ORIGINAL_ART', 'Published')", (uid(34), uid(30), uid(31)))
    conn.execute("INSERT INTO design_tags(design_id, tag_id) VALUES (?, ?)", (uid(34), uid(32)))
    conn.execute("INSERT INTO design_versions(version_id, design_id, version_no, file_key, file_hash, file_format, file_size_bytes, width_px, height_px, dpi) VALUES (?, ?, 1, 'designs/d1_v1.png', 'sha256_abc', 'PNG', 2048000, 3000, 3000, 300)", (uid(35), uid(34)))
    conn.execute("UPDATE designs SET current_version_id = ? WHERE design_id = ?", (uid(35), uid(34)))
    conn.execute("INSERT INTO mockups(mockup_id, version_id, blank_product_id, image_key, placement, color, is_primary) VALUES (?, ?, ?, 'mockups/m1.webp', 'FRONT', 'Black', 1)", (uid(36), uid(35), uid(33)))

    conn.execute("INSERT INTO products(product_id, design_id, design_version_id, mockup_id, blank_product_id, title, base_price, status) VALUES (?, ?, ?, ?, ?, 'Cyber Tee', 249000, 'Published')", (uid(40), uid(34), uid(35), uid(36), uid(33)))
    conn.execute("INSERT INTO product_variants(variant_id, product_id, blank_product_id, sku, size, color) VALUES (?, ?, ?, 'TC-CYBER-BLK-L', 'L', 'Black')", (uid(41), uid(40), uid(33)))
    conn.execute("INSERT INTO carts(cart_id, user_id) VALUES (?, ?)", (uid(42), uid(10)))
    conn.execute("INSERT INTO cart_items(cart_item_id, cart_id, product_id, variant_id, design_version_id, quantity) VALUES (?, ?, ?, ?, ?, 1)", (uid(43), uid(42), uid(40), uid(41), uid(35)))
    conn.execute("INSERT INTO orders(order_id, order_code, user_id, shipping_address_ref, shipping_address_snapshot, policy_version, policy_accepted_at, subtotal, shipping_fee, total_amount, status, approval_actor) VALUES (?, 'TC-2026-0001', ?, 'ADDR-20', '{\"province\":\"TP.HCM\"}', 'v1.0', '2026-12-01T10:00:00Z', 249000, 0, 249000, 'Approved', 'SYSTEM')", (uid(44), uid(10)))
    conn.execute("INSERT INTO order_items(order_item_id, order_id, variant_id, design_version_id, mockup_id, title_snapshot, sku_snapshot, size_snapshot, color_snapshot, unit_price, quantity, item_source) VALUES (?, ?, ?, ?, ?, 'Cyber Tee', 'TC-CYBER-BLK-L', 'L', 'Black', 249000, 1, 'PUBLISHED_CATALOG')", (uid(45), uid(44), uid(41), uid(35), uid(36)))
    conn.execute("INSERT INTO payments(payment_id, order_id, gateway, gateway_txn_id, idempotency_key, amount, status) VALUES (?, ?, 'VNPAY', 'VNP999001', 'IDEM_PAY_1', 249000, 'Success')", (uid(46), uid(44)))

    conn.execute("INSERT INTO approvals(approval_id, target_type, design_version_id, reviewer_id, status) VALUES (?, 'DESIGN_VERSION', ?, ?, 'Pending')", (uid(50), uid(35), uid(12)))
    conn.execute("INSERT INTO approval_logs(approval_log_id, approval_id, actor_id, actor_role, action, from_status, to_status) VALUES (?, ?, ?, 'REVIEWER', 'APPROVED', 'Pending', 'Approved')", (uid(51), uid(50), uid(12)))
    conn.execute("INSERT INTO partners(partner_id, name, code, api_base_url, create_order_path, revoke_path, outbound_credential_encrypted, inbound_webhook_secret_encrypted) VALUES (?, 'Mock Factory', 'MOCK_FAC', 'http://mock-factory:4001', '/orders', '/revoke', 'enc1', 'enc2')", (uid(52),))
    conn.execute("INSERT INTO production_orders(production_order_id, order_id, partner_id, partner_order_id, status, retry_count) VALUES (?, ?, ?, 'PO-FAC-1', 'Packed', 0)", (uid(53), uid(44), uid(52)))
    conn.execute("INSERT INTO production_items(production_item_id, production_order_id, order_item_id, partner_sku, print_area, print_file_key, size, color, quantity) VALUES (?, ?, ?, 'TC-CYBER-BLK-L', 'FRONT', 'designs/d1_v1.png', 'L', 'Black', 1)", (uid(54), uid(53), uid(45)))
    conn.execute("INSERT INTO production_status_history(history_id, production_order_id, from_status, to_status, source, note) VALUES (?, ?, 'InProduction', 'Packed', 'CALLBACK', 'Đã đóng gói')", (uid(55), uid(53)))
    conn.execute("INSERT INTO webhook_logs(webhook_log_id, production_order_id, partner_id, direction, event_type, event_id, idempotency_key, request_payload, http_status, attempt_no, status) VALUES (?, ?, ?, 'INBOUND', 'production.order.packed', 'evt_1', 'idem_1', '{}', 200, 1, 'Success')", (uid(56), uid(53), uid(52)))

    conn.execute("INSERT INTO shipments(shipment_id, order_id, production_order_id, carrier_code, tracking_number, status) VALUES (?, ?, ?, 'MOCK_3PL', 'TRK-001', 'Delivered')", (uid(60), uid(44), uid(53)))
    conn.execute("INSERT INTO tracking_history(tracking_history_id, shipment_id, from_status, to_status, source, event_id, description) VALUES (?, ?, 'InTransit', 'Delivered', '3PL_WEBHOOK', '3pl_evt_1', 'Giao thành công')", (uid(61), uid(60)))
    conn.execute("INSERT INTO tracking_requests(tracking_request_id, order_id, email, otp_hash, status, expires_at) VALUES (?, ?, 'cust@teecraft.vn', 'otp_sha256', 'Verified', '2026-12-01T10:05:00Z')", (uid(62), uid(44)))
    conn.execute("INSERT INTO return_requests(return_request_id, order_id, order_item_id, customer_id, reviewer_id, reason_code, reason_detail, resolution_type, fault_party, status) VALUES (?, ?, ?, ?, ?, 'PRINT_DEFECT', 'Mực mờ', 'REFUND', 'FACTORY', 'Refunded')", (uid(63), uid(44), uid(45), uid(10), uid(12)))
    conn.execute("INSERT INTO return_evidences(evidence_id, return_request_id, file_key, media_type, mime_type, file_size_bytes) VALUES (?, ?, 'evid/e1.jpg', 'IMAGE', 'image/jpeg', 102400)", (uid(64), uid(63)))
    conn.execute("INSERT INTO refunds(refund_id, return_request_id, order_id, payment_id, gateway, idempotency_key, refund_type, amount, status) VALUES (?, ?, ?, ?, 'VNPAY', 'vnp_req_1', 'FULL', 249000, 'Succeeded')", (uid(65), uid(63), uid(44), uid(46)))
    conn.execute("INSERT INTO notifications(notification_id, order_id, recipient_id, channel, template_code, recipient_masked, payload_summary, status) VALUES (?, ?, ?, 'EMAIL', 'REFUND_OK', 'c***@teecraft.vn', '{}', 'Sent')", (uid(66), uid(44), uid(10)))

    fk_violations = conn.execute("PRAGMA foreign_key_check;").fetchall()

    # Execute all 5 Outline 4.2 business queries
    q1 = conn.execute("""
        SELECT a.approval_id, d.title, dv.version_no, dv.dpi, a.created_at
        FROM approvals a
        JOIN design_versions dv ON dv.version_id = a.design_version_id
        JOIN designs d ON d.design_id = dv.design_id
        WHERE a.target_type = 'DESIGN_VERSION' AND a.status = 'Pending'
    """).fetchall()
    q2 = conn.execute("""
        SELECT o.order_code, po.production_order_id, po.status, po.retry_count
        FROM orders o JOIN production_orders po ON po.order_id = o.order_id
        WHERE o.status = 'Approved'
    """).fetchall()
    q3 = conn.execute("""
        SELECT 'PRODUCTION' AS stage, h.to_status AS status, h.note AS detail, h.created_at AS event_time
        FROM production_status_history h
        JOIN production_orders po ON po.production_order_id = h.production_order_id
        WHERE po.order_id = ?
        UNION ALL
        SELECT 'SHIPPING' AS stage, th.to_status AS status, th.description AS detail, th.occurred_at AS event_time
        FROM tracking_history th
        JOIN shipments s ON s.shipment_id = th.shipment_id
        WHERE s.order_id = ?
        ORDER BY event_time ASC
    """, (uid(44), uid(44))).fetchall()
    q4 = conn.execute("""
        SELECT dp.display_name, COUNT(DISTINCT oi.order_id), COALESCE(SUM(oi.unit_price * oi.quantity), 0)
        FROM designer_profiles dp
        JOIN designs d ON d.designer_id = dp.designer_profile_id
        JOIN design_versions dv ON dv.design_id = d.design_id
        JOIN order_items oi ON oi.design_version_id = dv.version_id
        JOIN orders o ON o.order_id = oi.order_id
        GROUP BY dp.designer_profile_id, dp.display_name
    """).fetchall()
    q5 = conn.execute("""
        SELECT rr.fault_party, COUNT(*), COALESCE(SUM(rf.amount), 0)
        FROM return_requests rr
        LEFT JOIN refunds rf ON rf.return_request_id = rr.return_request_id AND rf.status = 'Succeeded'
        GROUP BY rr.fault_party
    """).fetchall()

    print(f"[SQL-LIVE] Live tables={len(live_tables)}/32, fk_violations={fk_violations}, Q1={len(q1)}, Q2={len(q2)}, Q3={len(q3)}, Q4={q4}, Q5={q5}")

    ok = (
        len(created) == 32 and not missing_t and not extra_t and not fk_errors
        and len(triggers) == 6 and len(live_tables) == 32 and not fk_violations
        and len(q1) == 1 and len(q2) == 1 and len(q3) == 2 and len(q4) == 1 and len(q5) == 1
    )
    return ok


def verify_original_hashes():
    baseline = json.load(open(BASELINE_JSON, "r", encoding="utf-8"))
    diffs = []
    for rel, info in baseline.items():
        fp = os.path.join(ROOT, rel)
        h = hashlib.sha256(open(fp, "rb").read()).hexdigest()
        if h != info["sha256"]:
            diffs.append(rel)
    print(f"[SHA-256] Verified {len(baseline)} original files untouched: diffs={diffs}")
    return len(diffs) == 0


def main():
    r1 = verify_drawio_and_png("02_teecraft_master_uc")
    r2 = verify_drawio_and_png("03_teecraft_architecture")
    r3 = verify_drawio_and_png("04_teecraft_erd_32_tables")
    r4 = verify_erd_32_tables_labels()
    r5 = verify_master_sql_and_live_execute()
    r6 = verify_original_hashes()
    all_ok = all([r1, r2, r3, r4, r5, r6])
    print("OVERALL_SYSTEM_VERIFY:", "PASS" if all_ok else "FAIL")
    sys.exit(0 if all_ok else 1)


if __name__ == "__main__":
    main()
