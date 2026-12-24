import { useEffect, useState } from "react";
import { COLOR_SWATCHES, formatPrice, products } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { PaginationBar } from "../../../components/ui/PaginationBar";
import {
  ApiClientError,
  fetchAdminVariantsApi,
  updateAdminVariantApi,
} from "../../../services/api.client";

type VariantRow = {
  apiVariantId?: string;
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

export function P3CatalogSeedPanel({
  backendOnline = false,
  onRefreshAll,
}: {
  backendOnline?: boolean;
  onRefreshAll?: () => Promise<void>;
}) {
  const [variants, setVariants] = useState<VariantRow[]>(INITIAL_VARIANTS);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "paused">("all");
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const loadVariants = async () => {
    if (!backendOnline) return;
    try {
      const res = await fetchAdminVariantsApi();
      setVariants(
        res.items.map((v) => {
          const swatch = COLOR_SWATCHES.find((c) => c.name === v.color) || COLOR_SWATCHES[0];
          return {
            apiVariantId: v.variant_id,
            sku: v.sku,
            productTitle: v.product_title,
            size: v.size,
            color: v.color,
            colorHex: swatch.hex,
            price: Math.round(Number(v.base_price || 299000) + Number(v.price_delta || 0)),
            stock: v.stock,
            isAvailable: v.is_available,
          };
        }),
      );
    } catch (err) {
      setErrorMessage(
        err instanceof ApiClientError ? err.message : "Không thể tải danh sách biến thể từ máy chủ.",
      );
    }
  };

  useEffect(() => {
    void loadVariants();
  }, [backendOnline]);

  const toggleAvailable = async (row: VariantRow) => {
    setErrorMessage("");
    setStatusMessage("");
    const nextAvailable = !row.isAvailable;

    if (backendOnline && row.apiVariantId) {
      try {
        await updateAdminVariantApi(row.apiVariantId, { isAvailable: nextAvailable });
        setVariants((prev) =>
          prev.map((v) =>
            v.apiVariantId === row.apiVariantId ? { ...v, isAvailable: nextAvailable } : v,
          ),
        );
        setStatusMessage(
          `${nextAvailable ? "Đã mở bán lại" : "Đã tạm khóa"} biến thể ${row.sku}.`,
        );
        await onRefreshAll?.();
      } catch (err) {
        setErrorMessage(
          err instanceof ApiClientError ? err.message : "Không thể cập nhật trạng thái biến thể.",
        );
      }
      return;
    }

    setVariants((prev) =>
      prev.map((v) => (v.sku === row.sku ? { ...v, isAvailable: nextAvailable } : v)),
    );
    setStatusMessage(`${nextAvailable ? "Đã mở bán lại" : "Đã tạm khóa"} biến thể ${row.sku}.`);
  };

  const q = query.trim().toLowerCase();
  const filteredVariants = variants.filter((v) => {
    if (statusFilter === "active" && !v.isAvailable) return false;
    if (statusFilter === "paused" && v.isAvailable) return false;
    if (!q) return true;
    return (
      v.sku.toLowerCase().includes(q) ||
      v.productTitle.toLowerCase().includes(q) ||
      v.color.toLowerCase().includes(q)
    );
  });

  const activeCount = variants.filter((v) => v.isAvailable).length;
  const pausedCount = variants.length - activeCount;

  return (
    <div className="p3-panel" style={{ minWidth: 0, maxWidth: "100%" }}>
      <div className="dash-head admin-page-head">
        <div>
          <p>Kho phôi &amp; Sản phẩm</p>
          <h1>Quản trị Danh mục &amp; Biến thể SKU</h1>
          <span>
            Quản lý tồn kho phôi áo theo màu sắc, kích cỡ (S–3XL) và bật/tắt trạng thái mở bán trực
            tiếp trên Cửa hàng TeeCraft.
          </span>
        </div>
        <div className="p3-head-actions">
          <button
            type="button"
            className="outline"
            style={{ margin: 0 }}
            onClick={() => void loadVariants()}
          >
            <Icon name="refresh" size={16} /> Làm mới danh sách
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          className="p3-signed-bar"
          style={{ background: "var(--brand-primary-soft)", borderColor: "var(--brand-primary)" }}
        >
          <span>
            <Icon name="check" size={14} /> {statusMessage}
          </span>
          <button className="outline" onClick={() => setStatusMessage("")}>
            Ẩn thông báo
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="p3-conflict-box">
          <b>Lỗi:</b> {errorMessage}
        </div>
      )}

      <div className="metric-grid tc-kpi-4">
        <div>
          <span>Tổng biến thể đang quản trị</span>
          <b>{String(variants.length).padStart(2, "0")}</b>
          <small>Màu phôi × Kích cỡ (S–3XL)</small>
        </div>
        <div>
          <span>Đang mở bán trên cửa hàng</span>
          <b>{String(activeCount).padStart(2, "0")}</b>
          <small>Đồng bộ trực tiếp với Giỏ hàng</small>
        </div>
        <div className="accent">
          <span>Tạm ngưng / Hết phôi</span>
          <b>{String(pausedCount).padStart(2, "0")}</b>
          <small>Tự động khóa nút Thêm vào giỏ</small>
        </div>
        <div>
          <span>Kho thiết kế xuất bản</span>
          <b>500+ mẫu</b>
          <small>Đã kiểm duyệt &amp; sẵn sàng in POD</small>
        </div>
      </div>

      <section className="admin-surface admin-data-section">
        <div className="admin-section-head">
          <div>
            <p>Cấu hình biến thể bán ra</p>
            <h2>Danh sách SKU Phôi áo &amp; Màu sắc ({filteredVariants.length})</h2>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm mã SKU, tên áo, màu..."
              style={{
                padding: "8px 12px",
                borderRadius: 10,
                border: "1px solid var(--color-border)",
                minWidth: 210,
              }}
            />
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as "all" | "active" | "paused");
                setPage(1);
              }}
              style={{
                padding: "8px 12px",
                borderRadius: 10,
                border: "1px solid var(--color-border)",
                background: "#fff",
              }}
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="active">Đang bán</option>
              <option value="paused">Đã khóa</option>
            </select>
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
          {filteredVariants.slice((page - 1) * 10, page * 10).map((v) => (
            <div
              key={v.apiVariantId || v.sku}
              className="admin-order-row"
              style={{ gridTemplateColumns: "155px 1.4fr 150px 80px 115px 95px 140px" }}
            >
              <b className="p3-mono" style={{ fontSize: 12 }}>
                {v.sku}
              </b>
              <b>{v.productTitle}</b>
              <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <i
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: "50%",
                    background: v.colorHex,
                    border: "1px solid var(--color-border-strong)",
                    display: "inline-block",
                  }}
                />
                {v.color}
              </span>
              <span>{v.size}</span>
              <span>{formatPrice(v.price)}</span>
              <span>{v.stock} cái</span>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <i className={`p3-badge ${v.isAvailable ? "packed" : "neutral"}`}>
                  {v.isAvailable ? "Đang bán" : "Đã khóa"}
                </i>
                <button
                  className={v.isAvailable ? "outline" : "primary"}
                  style={{ margin: 0, padding: "5px 10px", fontSize: 12 }}
                  onClick={() => void toggleAvailable(v)}
                >
                  {v.isAvailable ? "Tạm khóa" : "Mở bán lại"}
                </button>
              </div>
            </div>
          ))}
        </div>
        <PaginationBar
          page={page}
          totalItems={filteredVariants.length}
          pageSize={10}
          onPageChange={setPage}
          itemLabel="biến thể"
        />
      </section>
    </div>
  );
}
