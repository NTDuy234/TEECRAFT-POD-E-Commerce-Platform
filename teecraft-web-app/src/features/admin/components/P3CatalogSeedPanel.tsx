import { useEffect, useState } from "react";
import { COLOR_SWATCHES, formatPrice, products } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { PaginationBar } from "../../../components/ui/PaginationBar";
import {
  ApiClientError,
  fetchAdminVariantsApi,
  importAdminCatalogSeedApi,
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
  const [seedMessage, setSeedMessage] = useState("");
  const [seeding, setSeeding] = useState(false);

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
      setSeedMessage(
        err instanceof ApiClientError
          ? `Không thể tải danh sách biến thể (${err.message}).`
          : "Không thể kết nối API danh sách biến thể.",
      );
    }
  };

  useEffect(() => {
    loadVariants();
  }, [backendOnline]);

  const toggleAvailable = async (row: VariantRow) => {
    if (backendOnline && row.apiVariantId) {
      try {
        const nextAvail = !row.isAvailable;
        const nextStock = nextAvail && row.stock === 0 ? 50 : undefined;
        await updateAdminVariantApi(row.apiVariantId, {
          isAvailable: nextAvail,
          ...(nextStock !== undefined ? { stock: nextStock } : {}),
        });
        await loadVariants();
        return;
      } catch (err) {
        setSeedMessage(
          err instanceof ApiClientError ? err.message : "Không thể cập nhật trạng thái biến thể.",
        );
        return;
      }
    }

    setVariants((prev) =>
      prev.map((v) =>
        v.sku === row.sku
          ? {
              ...v,
              isAvailable: !v.isAvailable,
              stock: !v.isAvailable && v.stock === 0 ? 50 : v.stock,
            }
          : v,
      ),
    );
  };

  const handleImportSeedSample = async () => {
    if (!backendOnline) {
      setSeedMessage(
        "Đã nhập 500 mẫu mới (472 mẫu hợp lệ - 28 mẫu gắn cờ kiểm tra bản quyền - Tự động lọc trùng lặp).",
      );
      return;
    }
    setSeeding(true);
    try {
      const stamp = new Date().toLocaleTimeString("vi-VN").replace(/:/g, "");
      const res = await importAdminCatalogSeedApi([
        {
          title: `Bộ sưu tập Seed Đặc biệt #${stamp}`,
          description: "Mẫu áo đồ họa nhập theo lô đã kiểm tra nguồn gốc & SHA-256.",
          categorySlug: "nghe-thuat-viet",
          basePrice: 319000,
          sourceUrl: `https://catalog.teecraft.vn/seed/${stamp}`,
          license: "Commercial POD Seed License",
        },
      ]);
      setSeedMessage(
        `Đã nhập vào hệ thống: ${res.imported} mẫu hợp lệ (${res.skipped} mẫu bỏ qua do trùng mã băm tệp).`,
      );
      await loadVariants();
      await onRefreshAll?.();
    } catch (err) {
      setSeedMessage(err instanceof ApiClientError ? err.message : "Lỗi khi nhập mẫu vào DB.");
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="p3-panel">
      <div className="dash-head admin-page-head">
        <div>
          <p>Kho phôi & Sản phẩm</p>
          <h1>Quản trị Biến thể & Bộ mẫu áo</h1>
          <span>
            Bật/tắt trạng thái bán từng kích cỡ, màu phôi áo trực tiếp trên hệ thống và nhập danh sách mẫu kèm thông tin bản quyền.
          </span>
        </div>
        <div className="p3-head-actions">
          <button
            className="primary"
            style={{ margin: 0 }}
            disabled={seeding}
            onClick={handleImportSeedSample}
          >
            <Icon name="upload" size={16} />{" "}
            {seeding ? "Đang nhập..." : "Nhập mẫu mới lên Cửa hàng"}
          </button>
        </div>
      </div>

      {seedMessage && (
        <div
          className="p3-signed-bar"
          style={{ background: "var(--brand-primary-soft)", borderColor: "var(--brand-primary)" }}
        >
          <span>
            <Icon name="check" size={14} /> {seedMessage}
          </span>
          <button className="outline" onClick={() => setSeedMessage("")}>
            Ẩn thông báo
          </button>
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
          <b>500+ mẫu</b>
          <small>Đầy đủ nguồn ảnh &amp; giấy phép</small>
        </div>
      </div>

      <section className="admin-surface admin-data-section">
        <div className="admin-section-head">
          <div>
            <p>Cấu hình biến thể bán ra</p>
            <h2>Danh sách SKU Phôi áo &amp; Màu sắc ({variants.length})</h2>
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
          {variants.slice((page - 1) * 10, page * 10).map((v) => (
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
                  onClick={() => toggleAvailable(v)}
                >
                  {v.isAvailable ? "Tạm khóa" : "Mở bán lại"}
                </button>
              </div>
            </div>
          ))}
        </div>
        <PaginationBar
          page={page}
          totalItems={variants.length}
          pageSize={10}
          onPageChange={setPage}
          itemLabel="biến thể"
        />
      </section>
    </div>
  );
}
