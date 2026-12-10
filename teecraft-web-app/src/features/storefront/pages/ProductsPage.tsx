import { useState } from "react";
import { COLOR_SWATCHES, products } from "../../../data/products.mock";
import { ProductCard } from "../../../components/commerce/ProductCard";
import { Icon } from "../../../components/ui/Icon";

const BLANK_TYPES = [
  "Tất cả phôi",
  "Áo thun Cổ tròn",
  "Áo thun Form rộng",
  "Áo thun Heavyweight",
] as const;

export function Products({
  onSelect,
  onAdd,
}: {
  onSelect: (id: number) => void;
  onAdd: (id: number) => void;
}) {
  const [category, setCategory] = useState("Tất cả");
  const [query, setQuery] = useState("");
  const [color, setColor] = useState("Tất cả");
  const [size, setSize] = useState("Tất cả");
  const [blankType, setBlankType] = useState<string>("Tất cả phôi");
  const [price, setPrice] = useState("Tất cả");
  const [sort, setSort] = useState("popular");
  const [page, setPage] = useState(1);

  const categories = [
    "Tất cả",
    "Nghệ thuật Việt",
    "Bộ sưu tập Đô thị",
    "Đồ họa tối giản",
    "Văn hóa Gen Z",
    "Cảm hứng Hoài cổ",
    "Thiên nhiên",
  ];
  const availableColors = (id: number) =>
    [
      ["Đen Classic", "Trắng Tinh", "Xám Heather"],
      ["Đen Classic", "Xanh Rừng"],
      ["Trắng Tinh", "Xám Heather"],
      ["Đen Classic", "Xanh Navy", "Trắng Tinh"],
    ][id % 4];
  const availableSizes = (id: number) =>
    id % 3 === 0
      ? ["S", "M", "L", "XL"]
      : id % 3 === 1
        ? ["M", "L", "XL", "XXL"]
        : ["S", "M", "L", "XL", "XXL"];
  const blankForId = (id: number) =>
    ["Áo thun Cổ tròn", "Áo thun Form rộng", "Áo thun Heavyweight"][id % 3];

  const shown = products
    .filter(
      (p) =>
        (category === "Tất cả" || p.category === category) &&
        (p.name.toLowerCase().includes(query.toLowerCase()) ||
          p.designer.toLowerCase().includes(query.toLowerCase())) &&
        (color === "Tất cả" || availableColors(p.id).includes(color)) &&
        (size === "Tất cả" || availableSizes(p.id).includes(size)) &&
        (blankType === "Tất cả phôi" || blankForId(p.id) === blankType) &&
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

  const pageSize = 12;
  const totalPages = Math.max(1, Math.ceil(shown.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = shown.slice((safePage - 1) * pageSize, safePage * pageSize);

  const resetFilters = () => {
    setCategory("Tất cả");
    setColor("Tất cả");
    setSize("Tất cả");
    setBlankType("Tất cả phôi");
    setPrice("Tất cả");
    setQuery("");
    setPage(1);
  };

  return (
    <main className="catalog-page tf-catalog-full">
      {/* Full-bleed TeeFury-style Photographic Banner */}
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
        {/* Horizontal TeeFury Dropdown Filter Bar (matching g1_teefury_catalog.png) */}
        <div className="tf-dropdown-filter-bar">
          <div className="search-box tf-catalog-search">
            <Icon name="search" size={16} />
            <input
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
            {categories.map((c) => (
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
            {["S", "M", "L", "XL", "XXL"].map((item) => (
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
            {BLANK_TYPES.map((b) => (
              <option key={b} value={b}>
                {b.toUpperCase()}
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
            onChange={(e) => setSort(e.target.value)}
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

        {/* Results Header + Top Square Aqua Pager (matching g1_teefury_catalog.png) */}
        <div className="results-line tf-results-header">
          <div className="tf-results-left">
            <h2 className="tf-results-count">Bộ sưu tập</h2>
            <span>
              <b>{shown.length}</b> Kết quả
              {category !== "Tất cả" && ` · ${category}`}
              {color !== "Tất cả" && ` · ${color}`}
              {size !== "Tất cả" && ` · Size ${size}`}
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
              key={p.id}
              product={p}
              onSelect={() => onSelect(p.id)}
              onAdd={() => onAdd(p.id)}
            />
          ))}
        </div>

        {shown.length > 0 && (
          <div className="tc-pagination">
            <button
              className="outline"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Trang trước
            </button>
            {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((n) => (
              <button
                key={n}
                className={safePage === n ? "primary dark" : "outline"}
                onClick={() => setPage(n)}
              >
                {n}
              </button>
            ))}
            <button
              className="outline"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Trang sau
            </button>
          </div>
        )}

        {shown.length === 0 && (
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
