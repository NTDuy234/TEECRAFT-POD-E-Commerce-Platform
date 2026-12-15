import { useEffect, useRef, useState } from "react";
import { COLOR_SWATCHES, products as baseProducts, type Product } from "../../../data/products.mock";
import { GARMENT_CATALOG } from "../../../components/commerce/shirtTypes";
import { ProductCard } from "../../../components/commerce/ProductCard";
import { Icon } from "../../../components/ui/Icon";
import { fetchShopProductsApi } from "../../../services/api.client";
import { mapApiProductToUiProduct } from "../../../services/catalog.adapter";

const CATEGORIES = [
  "Tất cả",
  "Nghệ thuật Việt",
  "Bộ sưu tập Đô thị",
  "Đồ họa tối giản",
  "Văn hóa Gen Z",
  "Cảm hứng Hoài cổ",
  "Thiên nhiên",
];

function buildPageNumbers(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }
  const pages: Array<number | "ellipsis"> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  if (start > 2) pages.push("ellipsis");
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < total - 1) pages.push("ellipsis");
  pages.push(total);
  return pages;
}

export function Products({
  catalogProducts = baseProducts,
  backendOnline = false,
  preset,
  onConsumePreset,
  onSelect,
  onAdd,
  wishlistIds = [],
  onToggleWishlist,
}: {
  catalogProducts?: Product[];
  backendOnline?: boolean;
  preset?: { category?: string; sort?: string; focusSearch?: boolean };
  onConsumePreset?: () => void;
  onSelect: (id: number, prodObj?: Product) => void;
  onAdd: (id: number, prodObj?: Product) => void;
  wishlistIds?: string[];
  onToggleWishlist?: (uiProductId: number, apiProductId?: string) => void;
}) {
  const [category, setCategory] = useState("Tất cả");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [color, setColor] = useState("Tất cả");
  const [size, setSize] = useState("Tất cả");
  const [blankType, setBlankType] = useState<string>("Tất cả phôi");
  const [price, setPrice] = useState("Tất cả");
  const [sort, setSort] = useState("popular");
  const [page, setPage] = useState(1);

  const [serverItems, setServerItems] = useState<Product[] | null>(null);
  const [serverTotal, setServerTotal] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!preset) return;
    if (preset.category || preset.sort || preset.focusSearch) {
      if (preset.category) setCategory(preset.category);
      if (preset.sort) setSort(preset.sort);
      setPage(1);
      if (preset.focusSearch) {
        window.setTimeout(() => searchInputRef.current?.focus(), 60);
      }
      onConsumePreset?.();
    }
  }, [preset, onConsumePreset]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQuery(query);
    }, 240);
    return () => window.clearTimeout(t);
  }, [query]);

  const pageSize = 12;

  useEffect(() => {
    if (!backendOnline) {
      setServerItems(null);
      setServerTotal(null);
      return;
    }

    let active = true;
    setIsLoading(true);
    const minPrice =
      price === "300.000 ₫ – 350.000 ₫" ? 300000 : price === "Trên 350.000 ₫" ? 350001 : undefined;
    const maxPrice =
      price === "Dưới 300.000 ₫" ? 299999 : price === "300.000 ₫ – 350.000 ₫" ? 350000 : undefined;

    fetchShopProductsApi({
      search: debouncedQuery || undefined,
      category: category !== "Tất cả" ? category : undefined,
      color: color !== "Tất cả" ? color : undefined,
      size: size !== "Tất cả" ? size : undefined,
      garment: blankType !== "Tất cả phôi" ? blankType : undefined,
      minPrice,
      maxPrice,
      sort,
      page,
      pageSize,
    })
      .then((res) => {
        if (!active) return;
        setServerTotal(res.total);
        setServerItems(res.items.map((item, idx) => mapApiProductToUiProduct(item, idx)));
      })
      .catch(() => {
        if (!active) return;
        setServerItems(null);
        setServerTotal(null);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [backendOnline, debouncedQuery, category, color, size, blankType, price, sort, page]);

  // Local fallback when offline
  const availableColors = (id: number) =>
    [
      ["Đen Classic", "Trắng Tinh", "Xám Heather"],
      ["Đen Classic", "Xanh Rừng"],
      ["Trắng Tinh", "Xám Heather"],
      ["Đen Classic", "Xanh Navy", "Trắng Tinh"],
    ][id % 4];
  const availableSizes = (id: number) =>
    id % 3 === 0
      ? ["S", "M", "L", "XL", "2XL", "3XL"]
      : id % 3 === 1
        ? ["M", "L", "XL", "2XL"]
        : ["S", "M", "L", "XL", "2XL"];

  const localShown = catalogProducts
    .filter(
      (p) =>
        (category === "Tất cả" || p.category === category) &&
        (p.name.toLowerCase().includes(query.toLowerCase()) ||
          p.designer.toLowerCase().includes(query.toLowerCase())) &&
        (color === "Tất cả" || availableColors(p.id).includes(color)) &&
        (size === "Tất cả" || availableSizes(p.id).includes(size)) &&
        (blankType === "Tất cả phôi" || (p.garmentKey || "crew-tee") === blankType) &&
        (price === "Tất cả" ||
          (price === "Dưới 300.000 ₫" && p.price < 300000) ||
          (price === "300.000 ₫ – 350.000 ₫" && p.price >= 300000 && p.price <= 350000) ||
          (price === "Trên 350.000 ₫" && p.price > 350000)),
    )
    .sort((a, b) => {
      if (sort === "low") return a.price - b.price;
      if (sort === "high") return b.price - a.price;
      if (sort === "new") return b.id - a.id;
      return Number(b.rating) - Number(a.rating);
    });

  const usingServer = backendOnline && serverItems !== null && serverTotal !== null;
  const totalCount = usingServer ? serverTotal! : localShown.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = usingServer
    ? serverItems!
    : localShown.slice((safePage - 1) * pageSize, safePage * pageSize);

  const resetFilters = () => {
    setCategory("Tất cả");
    setColor("Tất cả");
    setSize("Tất cả");
    setBlankType("Tất cả phôi");
    setPrice("Tất cả");
    setQuery("");
    setSort("popular");
    setPage(1);
  };

  const isLiked = (p: Product) =>
    wishlistIds.includes(p.apiProductId || "") || wishlistIds.includes(String(p.id));

  const pagerNumbers = buildPageNumbers(safePage, totalPages);

  return (
    <main className="catalog-page tf-catalog-full">
      <section className="tf-catalog-banner tf-catalog-banner-bleed">
        <div className="tf-catalog-banner-inner">
          <div className="tf-banner-badge">Chỉ từ 289K</div>
          <div>
            <p>Bộ sưu tập áo thun nghệ sĩ độc lập</p>
            <h1>Áo thun Thiết kế Mới</h1>
            <span>
              Chọn hình in yêu thích, phôi áo cotton thoáng mát và màu sắc hợp phong cách bạn.
            </span>
          </div>
        </div>
      </section>

      <div className="tf-catalog-container">
        <div className="tf-dropdown-filter-bar">
          <div className="search-box tf-catalog-search">
            <Icon name="search" size={16} />
            <input
              ref={searchInputRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm mẫu áo hoặc nghệ sĩ..."
            />
          </div>

          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            aria-label="Danh mục"
            className="tf-select-filter"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c === "Tất cả" ? "DANH MỤC: TẤT CẢ" : c.toUpperCase()}
              </option>
            ))}
          </select>

          <select
            value={color}
            onChange={(e) => {
              setColor(e.target.value);
              setPage(1);
            }}
            aria-label="Màu phôi"
            className="tf-select-filter"
          >
            <option value="Tất cả">MÀU PHÔI: TẤT CẢ</option>
            {COLOR_SWATCHES.map((sw) => (
              <option key={sw.name} value={sw.name}>
                {sw.name.toUpperCase()}
              </option>
            ))}
          </select>

          <select
            value={size}
            onChange={(e) => {
              setSize(e.target.value);
              setPage(1);
            }}
            aria-label="Kích cỡ"
            className="tf-select-filter"
          >
            <option value="Tất cả">SIZE: TẤT CẢ</option>
            {["S", "M", "L", "XL", "2XL", "3XL"].map((item) => (
              <option key={item} value={item}>
                SIZE {item}
              </option>
            ))}
          </select>

          <select
            value={blankType}
            onChange={(e) => {
              setBlankType(e.target.value);
              setPage(1);
            }}
            aria-label="Kiểu phôi áo"
            className="tf-select-filter"
          >
            <option value="Tất cả phôi">KIỂU PHÔI: TẤT CẢ</option>
            {GARMENT_CATALOG.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label.toUpperCase()}
              </option>
            ))}
          </select>

          <select
            value={price}
            onChange={(e) => {
              setPrice(e.target.value);
              setPage(1);
            }}
            aria-label="Khoảng giá"
            className="tf-select-filter"
          >
            <option value="Tất cả">GIÁ: TẤT CẢ</option>
            <option value="Dưới 300.000 ₫">Dưới 300.000 ₫</option>
            <option value="300.000 ₫ – 350.000 ₫">300.000 ₫ – 350.000 ₫</option>
            <option value="Trên 350.000 ₫">Trên 350.000 ₫</option>
          </select>

          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
            aria-label="Sắp xếp"
            className="tf-select-filter"
          >
            <option value="popular">SẮP XẾP: BÁN CHẠY</option>
            <option value="new">MỚI NHẤT</option>
            <option value="low">GIÁ THẤP → CAO</option>
            <option value="high">GIÁ CAO → THẤP</option>
          </select>

          <button className="tf-unfilter-btn" onClick={resetFilters}>
            XÓA LỌC
          </button>
        </div>

        <div className="results-line tf-results-header">
          <div className="tf-results-left">
            <h2 className="tf-results-count">Bộ sưu tập</h2>
            <span>
              <b>{totalCount}</b> Kết quả
              {category !== "Tất cả" && ` · ${category}`}
              {color !== "Tất cả" && ` · ${color}`}
              {size !== "Tất cả" && ` · Size ${size}`}
              {blankType !== "Tất cả phôi" &&
                ` · ${GARMENT_CATALOG.find((g) => g.id === blankType)?.label || blankType}`}
              {isLoading && " · Đang tải..."}
            </span>
          </div>
          <div className="tf-pager-inline">
            <button
              type="button"
              className="tf-pager-sq"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              aria-label="Trang trước"
            >
              ←
            </button>
            <span>
              Trang {safePage} / {totalPages}
            </span>
            <button
              type="button"
              className="tf-pager-sq active"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Trang sau"
            >
              →
            </button>
          </div>
        </div>

        <div className="product-grid catalog">
          {pageItems.map((p) => (
            <ProductCard
              key={p.apiProductId || p.id}
              product={p}
              liked={isLiked(p)}
              onToggleWishlist={() => onToggleWishlist?.(p.id, p.apiProductId)}
              onSelect={() => onSelect(p.id, p)}
              onAdd={() => onAdd(p.id, p)}
            />
          ))}
        </div>

        {totalCount > 0 && (
          <div className="tc-pagination">
            <button
              className="outline"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Trang trước
            </button>
            {pagerNumbers.map((entry, idx) =>
              entry === "ellipsis" ? (
                <span key={`el-${idx}`} style={{ padding: "0 6px", color: "var(--color-text-secondary)" }}>
                  …
                </span>
              ) : (
                <button
                  key={entry}
                  className={safePage === entry ? "primary dark" : "outline"}
                  onClick={() => setPage(entry)}
                >
                  {entry}
                </button>
              ),
            )}
            <button
              className="outline"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Trang sau
            </button>
          </div>
        )}

        {totalCount === 0 && !isLoading && (
          <div className="empty-state">
            <p>Không tìm thấy sản phẩm phù hợp với bộ lọc hiện tại.</p>
            <button className="outline" onClick={resetFilters}>
              Đặt lại bộ lọc
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
