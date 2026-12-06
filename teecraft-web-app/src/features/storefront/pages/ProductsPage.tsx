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
    <main className="catalog-page">
      <section className="tf-catalog-banner">
        <div className="tf-banner-badge">Chỉ từ 289K</div>
        <div>
          <p>Bộ sưu tập áo thun nghệ sĩ độc lập</p>
          <h1>Áo thun Thiết kế Mới</h1>
          <span>
            Chọn hình in yêu thích, phôi áo cotton thoáng mát và màu sắc hợp phong cách bạn.
          </span>
        </div>
      </section>

      <div className="catalog-tools">
        <div className="category-pills">
          {categories.map((c) => (
            <button
              className={category === c ? "active" : ""}
              onClick={() => {
                setCategory(c);
                setPage(1);
              }}
              key={c}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="search-box">
          <Icon name="search" size={18} />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm mẫu áo hoặc nghệ sĩ..."
          />
        </div>
      </div>

      <div className="teefury-filter-bar">
        <div className="teefury-filter-group">
          <span>Màu phôi:</span>
          <button
            className={`teefury-pill-btn ${color === "Tất cả" ? "active" : ""}`}
            onClick={() => {
              setColor("Tất cả");
              setPage(1);
            }}
          >
            Tất cả
          </button>
          {COLOR_SWATCHES.map((sw) => (
            <button
              key={sw.name}
              className={`teefury-pill-btn ${color === sw.name ? "active" : ""}`}
              onClick={() => {
                setColor(sw.name);
                setPage(1);
              }}
              title={sw.name}
            >
              <i className="mini-swatch" style={{ backgroundColor: sw.hex }} />
              {sw.name}
            </button>
          ))}
        </div>

        <div className="teefury-filter-group">
          <span>Size:</span>
          {["Tất cả", "S", "M", "L", "XL", "XXL"].map((item) => (
            <button
              key={item}
              className={`teefury-pill-btn ${size === item ? "active" : ""}`}
              onClick={() => {
                setSize(item);
                setPage(1);
              }}
            >
              {item}
            </button>
          ))}
        </div>

        <div className="teefury-filter-group" style={{ marginLeft: "auto" }}>
          <select
            value={blankType}
            onChange={(e) => {
              setBlankType(e.target.value);
              setPage(1);
            }}
            aria-label="Kiểu phôi áo"
            className="tc-filter-select"
          >
            {BLANK_TYPES.map((b) => (
              <option key={b} value={b}>
                {b}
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
            className="tc-filter-select"
          >
            <option value="Tất cả">Mọi mức giá</option>
            <option value="Dưới 300.000 ₫">Dưới 300.000 ₫</option>
            <option value="300.000 ₫ – 350.000 ₫">300.000 ₫ – 350.000 ₫</option>
            <option value="Trên 350.000 ₫">Trên 350.000 ₫</option>
          </select>
          <button className="clear-filters" onClick={resetFilters}>
            Xóa lọc
          </button>
        </div>
      </div>

      <div className="results-line">
        <span className="tf-results-count">
          <b>{shown.length}</b> mẫu thiết kế · Trang {safePage}/{totalPages} (tối đa 24 mẫu/trang){" "}
          <small>
            {category !== "Tất cả" && `· ${category}`}{" "}
            {blankType !== "Tất cả phôi" && `· ${blankType}`}{" "}
            {color !== "Tất cả" && `· Màu ${color}`} {size !== "Tất cả" && `· Cỡ ${size}`}
          </small>
        </span>
        <select value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="popular">Phổ biến nhất</option>
          <option value="new">Mới nhất</option>
          <option value="low">Giá thấp đến cao</option>
          <option value="high">Giá cao đến thấp</option>
        </select>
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
    </main>
  );
}
