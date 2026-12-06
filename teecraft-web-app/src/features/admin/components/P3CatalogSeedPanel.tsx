import { useState } from "react";
import { COLOR_SWATCHES, formatPrice, products } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";

type VariantRow = {
  sku: string;
  productTitle: string;
  size: string;
  color: string;
  colorHex: string;
  price: number;
  stock: number;
  isAvailable: boolean;
};

const INITIAL_VARIANTS: VariantRow[] = products.slice(0, 6).flatMap((p, idx) => [
  {
    sku: `TC-${String(p.id).padStart(3, "0")}-BLK-L`,
    productTitle: p.name,
    size: "L",
    color: COLOR_SWATCHES[0].name,
    colorHex: COLOR_SWATCHES[0].hex,
    price: p.price,
    stock: idx === 2 ? 0 : 120 - idx * 12,
    isAvailable: idx !== 2,
  },
  {
    sku: `TC-${String(p.id).padStart(3, "0")}-NVY-XL`,
    productTitle: p.name,
    size: "XL",
    color: COLOR_SWATCHES[1].name,
    colorHex: COLOR_SWATCHES[1].hex,
    price: p.price + 20000,
    stock: 85 - idx * 8,
    isAvailable: true,
  },
]);

export function P3CatalogSeedPanel() {
  const [variants, setVariants] = useState<VariantRow[]>(INITIAL_VARIANTS);
  const [seedProgress, setSeedProgress] = useState<"idle" | "done">("idle");

  const toggleAvailable = (sku: string) => {
    setVariants((prev) =>
      prev.map((v) =>
        v.sku === sku
          ? { ...v, isAvailable: !v.isAvailable, stock: !v.isAvailable && v.stock === 0 ? 50 : v.stock }
          : v,
      ),
    );
  };

  return (
    <div className="p3-panel">
      <div className="dash-head admin-page-head">
        <div>
          <p>Kho phôi & Sản phẩm</p>
          <h1>Quản trị Biến thể & Bộ mẫu áo</h1>
          <span>
            Bật/tắt trạng thái bán từng kích cỡ, màu phôi áo và nhập danh sách mẫu kèm thông tin bản quyền.
          </span>
        </div>
        <div className="p3-head-actions">
          <button
            className="primary"
            style={{ margin: 0 }}
            onClick={() => setSeedProgress("done")}
          >
            <Icon name="upload" size={16} /> Nhập danh sách mẫu mới
          </button>
        </div>
      </div>

      {seedProgress === "done" && (
        <div className="p3-signed-bar" style={{ background: "var(--brand-primary-soft)", borderColor: "var(--brand-primary)" }}>
          <span>
            <Icon name="check" size={14} /> Đã nhập <b>500 mẫu mới</b> (472 mẫu hợp lệ · 28 mẫu gắn cờ kiểm tra bản quyền · Tự động lọc trùng lặp).
          </span>
          <button className="outline" onClick={() => setSeedProgress("idle")}>
            Ẩn thông báo
          </button>
        </div>
      )}

      <div className="metric-grid" style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
        <div>
          <span>Tổng biến thể sản phẩm</span>
          <b>{String(variants.length).padStart(2, "0")}</b>
          <small>Màu phôi × Kích cỡ (S–2XL)</small>
        </div>
        <div>
          <span>Đang mở bán trên cửa hàng</span>
          <b>{String(variants.filter((v) => v.isAvailable).length).padStart(2, "0")}</b>
          <small>Đồng bộ trực tiếp với Giỏ hàng</small>
        </div>
        <div className="accent">
          <span>Tạm ngưng / Hết phôi</span>
          <b>{String(variants.filter((v) => !v.isAvailable).length).padStart(2, "0")}</b>
          <small>Tự động khóa nút Thêm vào giỏ</small>
        </div>
        <div>
          <span>Thư viện mẫu gốc</span>
          <b>500 mẫu</b>
          <small>Đầy đủ nguồn ảnh &amp; giấy phép</small>
        </div>
      </div>

      <section className="admin-surface admin-data-section">
        <div className="admin-section-head">
          <div>
            <p>Cấu hình biến thể bán ra</p>
            <h2>Danh sách SKU Phôi áo &amp; Màu sắc</h2>
          </div>
        </div>
        <div className="admin-table-wrap">
          <div
            className="admin-order-row admin-table-head"
            style={{ gridTemplateColumns: "155px 1.4fr 150px 80px 115px 95px 140px" }}
          >
            <span>Mã SKU</span>
            <span>Sản phẩm</span>
            <span>Màu phôi</span>
            <span>Size</span>
            <span>Giá bán</span>
            <span>Tồn phôi</span>
            <span>Trạng thái bán</span>
          </div>
          {variants.map((v) => (
            <div
              key={v.sku}
              className="admin-order-row"
              style={{ gridTemplateColumns: "155px 1.4fr 150px 80px 115px 95px 140px" }}
            >
              <b className="p3-mono" style={{ fontSize: 12 }}>{v.sku}</b>
              <b>{v.productTitle}</b>
              <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <i style={{ width: 12, height: 12, borderRadius: "50%", background: v.colorHex, border: "1px solid var(--color-border-strong)", display: "inline-block" }} />
                {v.color}
              </span>
              <span>{v.size}</span>
              <span>{formatPrice(v.price)}</span>
              <span>{v.stock} cái</span>
              <button
                className={v.isAvailable ? "outline" : "primary"}
                style={{ margin: 0, padding: "6px 10px", fontSize: 12 }}
                onClick={() => toggleAvailable(v.sku)}
              >
                {v.isAvailable ? "Đang bán · Tạm khóa" : "Đã khóa · Mở lại"}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
