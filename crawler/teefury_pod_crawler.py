"""
TeeFury POD T-Shirt Crawler -> WooCommerce CSV & TeeCraft Dataset (500 san pham)
Ap dung quy trinh Lab 3 (EC312): thu thap du lieu thuc te -> lam sach -> chuan hoa danh muc -> xuat CSV/JSON.

Cai dat:  pip install beautifulsoup4
Chay:     python teefury_pod_crawler.py
"""
import csv
import html
import json
import os
import re
import time
import urllib.error
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

# ===================== CAU HINH =====================
BASE_URL = "https://teefury.com"
TARGET = 500
PAGE_SIZE = 250
DELAY = 0.6  # giay nghi giua cac request (lich su voi server)

OUT_DIR = Path(__file__).resolve().parent / "output"
OUTPUT_CSV = OUT_DIR / "teecraft_500_products.csv"
OUTPUT_JSON = OUT_DIR / "teecraft_500_products.json"
OUTPUT_LOG = OUT_DIR / "crawl_run_log.txt"

WC_COLUMNS = [
    "ID", "Type", "SKU", "Name", "Published", "Is featured?",
    "Visibility in catalog", "Short description", "Description",
    "In stock?", "Regular price", "Sale price", "Categories", "Tags",
    "Images", "Attribute 1 name", "Attribute 1 value(s)",
    "Attribute 1 visible", "Attribute 1 global",
    "Artist", "Source URL",
]

# 6 danh muc chinh thuc cua TeeCraft (Phuong an 2 - bam sat TeeFury)
CATEGORIES_META = [
    ("50000000-0000-4000-8000-000000000001", "Anime & Manga", "anime-manga"),
    ("50000000-0000-4000-8000-000000000002", "Gaming & Pop Culture", "gaming-pop-culture"),
    ("50000000-0000-4000-8000-000000000003", "Phim ảnh & Văn hóa đại chúng", "phim-anh-van-hoa"),
    ("50000000-0000-4000-8000-000000000004", "Nghệ thuật & Minh họa", "nghe-thuat-minh-hoa"),
    ("50000000-0000-4000-8000-000000000005", "Hoài cổ & Retro", "hoai-co-retro"),
    ("50000000-0000-4000-8000-000000000006", "Thiên nhiên & Động vật", "thien-nhien-dong-vat"),
]

CATEGORY_RULES = [
    ("Anime & Manga", [
        "anime", "manga", "ghibli", "totoro", "naruto", "one piece", "dragon ball",
        "sailor", "kaiju", "godzilla", "samurai", "tokyo", "japan", "mecha", "evangelion",
        "akira", "spirited", "mononoke", "studio ghibli", "otaku",
    ]),
    ("Gaming & Pop Culture", [
        "gaming", "game", "gamer", "zelda", "mario", "nintendo", "pixel", "rpg",
        "final fantasy", "dark souls", "pokemon", "pikachu", "metroid", "arcade",
        "playstation", "xbox", "skyrim", "witcher", "minecraft", "sonic", "kirby",
    ]),
    ("Phim ảnh & Văn hóa đại chúng", [
        "movie", "movies", "tv", "sci-fi", "scifi", "star wars", "marvel", "dc",
        "horror", "cinema", "harry potter", "doctor who", "comic", "superhero",
        "alien", "jurassic", "batman", "spider", "lotr", "hobbit", "stranger",
        "dune", "trek", "ghostbusters", "disney", "pixar", "simpsons",
    ]),
    ("Hoài cổ & Retro", [
        "retro", "vintage", "80s", "80's", "90s", "90's", "nostalgia", "synthwave",
        "vaporwave", "cassette", "vhs", "neon", "old school", "rad", "sunset", "disco",
        "198", "199", "throwback",
    ]),
    ("Nghệ thuật & Minh họa", [
        "art", "illustration", "minimal", "skull", "space", "astronomy", "music",
        "book", "coffee", "typography", "graphic", "abstract", "design", "moon", "sun",
        "tattoo", "wave", "geometric", "ink", "paint", "aesthetic", "tarot", "magic",
    ]),
    ("Thiên nhiên & Động vật", [
        "cat", "cats", "kitty", "dog", "animal", "animals", "nature", "wolf", "fox",
        "bear", "owl", "forest", "mountain", "flower", "botanical", "panda", "shark",
        "whale", "octopus", "frog", "duck", "bird", "bee", "tree", "ocean",
    ]),
]

PRICE_TIERS_VND = [289000, 299000, 309000, 319000, 329000, 339000, 349000, 359000]

COLOR_MAP_RULES = [
    ("Đen Classic", ("black", "blk", "onyx", "jet")),
    ("Xanh Navy", ("navy", "nav", "royal", "roy", "blue", "blu", "turquoise", "tur", "sapphire", "cobalt", "slate")),
    ("Trắng Tinh", ("white", "wht", "cream", "crm", "natural", "nat", "sand", "ivory", "vanilla")),
    ("Xám Heather", ("heather", "htg", "htr", "gray", "grey", "gry", "charcoal", "chr", "silver", "ash", "graphite")),
    ("Xanh Rừng", ("green", "grn", "forest", "for", "olive", "oli", "kelly", "kel", "teal", "mint", "sage", "pine")),
]


def map_teefury_color(raw_text: str) -> str | None:
    low = (raw_text or "").lower()
    for tc_color, tokens in COLOR_MAP_RULES:
        if any(tok in low for tok in tokens):
            return tc_color
    return None


def extract_color_images(prod: dict, primary_img: str) -> dict[str, str]:
    color_imgs: dict[str, str] = {}
    # 1. Uu tien lay anh theo tung variant color trong JSON cua TeeFury
    for v in (prod.get("variants") or []):
        fi = (v.get("featured_image") or {}).get("src") or ""
        if not fi.startswith("https://"):
            continue
        clean_src = fi.split("?")[0]
        raw_color = f"{v.get('option2') or ''} {v.get('option1') or ''} {v.get('title') or ''} {clean_src}"
        tc_color = map_teefury_color(raw_color)
        if tc_color and tc_color not in color_imgs:
            color_imgs[tc_color] = clean_src

    # 2. Quet them danh sach images (-bas-color-xxx, -tee-color-xxx) de bo sung du mau
    for im in (prod.get("images") or []):
        src = im.get("src") or ""
        if not src.startswith("https://"):
            continue
        clean_src = src.split("?")[0]
        # Uu tien anh mockup ao (-bas-color- / -tee-color-) hon anh file-color-
        fname = clean_src.rsplit("/", 1)[-1].lower()
        if "file-color-" in fname and len(color_imgs) >= 1:
            continue
        tc_color = map_teefury_color(fname)
        if tc_color and tc_color not in color_imgs:
            color_imgs[tc_color] = clean_src

    if not color_imgs:
        color_imgs["Đen Classic"] = primary_img
    return color_imgs


class _HTMLTextExtractor(HTMLParser):
    def __init__(self):
        super().__init__()
        self._parts: list[str] = []

    def handle_data(self, data: str) -> None:
        self._parts.append(data)

    def get_text(self) -> str:
        return " ".join(self._parts)


def clean_html_text(raw_html: str) -> str:
    if not raw_html:
        return ""
    parser = _HTMLTextExtractor()
    parser.feed(raw_html)
    text = html.unescape(parser.get_text())
    return re.sub(r"\s+", " ", text).strip()


def normalize_title_key(title: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", title.lower())


def is_valid_tshirt(product: dict) -> bool:
    title = (product.get("title") or "").strip()
    ptype = (product.get("product_type") or "").strip().lower()
    if not title or "test" in title.lower():
        return False
    # Chi giu ao thun POD (Tee / T-Shirt), loai poster/coc/sticker/hoodie
    if ptype and not any(k in ptype for k in ("tee", "t-shirt", "shirt")):
        return False
    images = product.get("images") or []
    if not images or not (images[0].get("src") or "").startswith("https://"):
        return False
    return True


def classify_category(title: str, tags: list[str], rr_index: int) -> str:
    haystack = " ".join([title.lower(), *[str(t).lower() for t in tags]])
    for cat_name, keywords in CATEGORY_RULES:
        if any(kw in haystack for kw in keywords):
            return cat_name
    fallback = ["Nghệ thuật & Minh họa", "Hoài cổ & Retro", "Thiên nhiên & Động vật"]
    return fallback[rr_index % len(fallback)]


def map_price_vnd(raw_usd: str, idx: int) -> int:
    try:
        usd = float(raw_usd)
    except (TypeError, ValueError):
        return PRICE_TIERS_VND[idx % len(PRICE_TIERS_VND)]
    # Quy doi gia USD ($20-$32) sang khung gia POD Viet Nam 289k-359k
    tier_idx = min(len(PRICE_TIERS_VND) - 1, max(0, int(round((usd - 18.0) / 2.0))))
    return PRICE_TIERS_VND[tier_idx]


def fetch_json(url: str) -> dict:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "Accept": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    log_lines: list[str] = []

    def log(msg: str):
        print(msg)
        log_lines.append(msg)

    COLLECTION_SOURCES = [
        ("anime", "Anime & Manga", 95),
        ("gaming", "Gaming & Pop Culture", 95),
        ("animals", "Thiên nhiên & Động vật", 85),
        ("tees", None, TARGET),
    ]

    log("=== BAT DAU CAO DU LIEU POD TU TEEFURY (MUC TIEU: 500 SAN PHAM) ===")
    log(f"Nguon: {BASE_URL}/collections/{{anime,gaming,animals,tees}}/products.json")

    rows: list[dict] = []
    json_records: list[dict] = []
    seen_titles: set[str] = set()
    seen_imgs: set[str] = set()
    seen_handles: set[str] = set()
    rr_idx = 0

    for col_slug, forced_cat, col_cap in COLLECTION_SOURCES:
        if len(rows) >= TARGET:
            break
        col_added = 0
        page = 1
        max_pages = 12
        while len(rows) < TARGET and col_added < col_cap and page <= max_pages:
            url = f"{BASE_URL}/collections/{col_slug}/products.json?limit={PAGE_SIZE}&page={page}"
            log(f"\n[{col_slug} - Page {page}] Dang tai {url} ...")
            try:
                payload = fetch_json(url)
            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
                log(f"  -> Loi tai {col_slug} page {page}: {exc}")
                break

            products = payload.get("products") or []
            if not products:
                log(f"  -> Het du lieu trong collection '{col_slug}'.")
                break

            log(f"  -> Nhan {len(products)} san pham tho, dang loc & lam sach...")
            for prod in products:
                if len(rows) >= TARGET or col_added >= col_cap:
                    break
                if not is_valid_tshirt(prod):
                    continue

                title = re.sub(r"\s+", " ", prod.get("title", "")).strip()
                handle = (prod.get("handle") or "").strip()
                norm_key = normalize_title_key(title)
                img_url = prod["images"][0]["src"].split("?")[0]

                if not norm_key or norm_key in seen_titles or img_url in seen_imgs or handle in seen_handles:
                    continue

                seen_titles.add(norm_key)
                seen_imgs.add(img_url)
                seen_handles.add(handle)

                artist = re.sub(r"\s+", " ", prod.get("vendor") or "TeeFury Artist").strip()
                tags = [str(t).strip() for t in (prod.get("tags") or []) if str(t).strip()]
                category = forced_cat or classify_category(title, tags, rr_idx)
                rr_idx += 1

                variants = prod.get("variants") or []
                raw_price = variants[0].get("price") if variants else "24.00"
                price_vnd = map_price_vnd(raw_price, len(rows))

                body_clean = clean_html_text(prod.get("body_html") or "")
                if len(body_clean) < 20:
                    short_desc = f"Áo thun đồ họa độc bản thiết kế bởi {artist}, in DTG sắc nét trên phôi Cotton 250gsm."
                else:
                    short_desc = body_clean[:280]

                sku = f"TF-{str(len(rows) + 1).zfill(4)}"
                source_url = f"{BASE_URL}/products/{handle}"
                color_images = extract_color_images(prod, img_url)
                primary_color = next(iter(color_images.keys()))
                primary_img_url = color_images[primary_color]
                all_imgs = ", ".join(dict.fromkeys([primary_img_url, *[im["src"].split("?")[0] for im in prod["images"][:5] if im.get("src")]]))
                clean_tags = ", ".join([t for t in tags if not t.lower().startswith("artist-")][:5]) or category

                wc_row = {
                    "ID": "",
                    "Type": "simple",
                    "SKU": sku,
                    "Name": title,
                    "Published": 1,
                    "Is featured?": 1 if len(rows) < 12 else 0,
                    "Visibility in catalog": "visible",
                    "Short description": short_desc,
                    "Description": short_desc,
                    "In stock?": 1,
                    "Regular price": price_vnd,
                    "Sale price": "",
                    "Categories": category,
                    "Tags": clean_tags,
                    "Images": all_imgs,
                    "Attribute 1 name": "Kích cỡ",
                    "Attribute 1 value(s)": "S, M, L, XL, 2XL, 3XL",
                    "Attribute 1 visible": 1,
                    "Attribute 1 global": 0,
                    "Artist": artist,
                    "Source URL": source_url,
                }
                rows.append(wc_row)
                col_added += 1
                json_records.append({
                    "sku": sku,
                    "title": title,
                    "artist": artist,
                    "category": category,
                    "base_price": price_vnd,
                    "description": short_desc,
                    "image_url": primary_img_url,
                    "primary_color": primary_color,
                    "color_images": color_images,
                    "source_url": source_url,
                    "handle": handle,
                })

                idx_now = len(rows)
                if idx_now <= 10 or idx_now % 25 == 0 or idx_now == TARGET:
                    log(f"[{idx_now}/{TARGET}] {title} | {artist} | {category} | {price_vnd:,}d")

            page += 1
            time.sleep(DELAY)

    # Xuat CSV chuan WooCommerce / Excel (utf-8-sig)
    with open(OUTPUT_CSV, "w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=WC_COLUMNS)
        writer.writeheader()
        writer.writerows(rows)

    # Xuat JSON cho script import PostgreSQL
    with open(OUTPUT_JSON, "w", encoding="utf-8") as f:
        json.dump(json_records, f, ensure_ascii=False, indent=2)

    # Thong ke theo danh muc
    cat_counts: dict[str, int] = {}
    for r in rows:
        cat_counts[r["Categories"]] = cat_counts.get(r["Categories"], 0) + 1

    log("\n=== HOAN TAT CAO DU LIEU ===")
    log(f"Tong so san pham sach: {len(rows)} / {TARGET}")
    log(f"File CSV (WooCommerce/Excel): {OUTPUT_CSV}")
    log(f"File JSON (Import DB):        {OUTPUT_JSON}")
    log("Phan bo theo 6 danh muc:")
    for _, cat_name, _ in CATEGORIES_META:
        log(f"  - {cat_name}: {cat_counts.get(cat_name, 0)} san pham")

    with open(OUTPUT_LOG, "w", encoding="utf-8") as f:
        f.write("\n".join(log_lines) + "\n")


if __name__ == "__main__":
    main()
