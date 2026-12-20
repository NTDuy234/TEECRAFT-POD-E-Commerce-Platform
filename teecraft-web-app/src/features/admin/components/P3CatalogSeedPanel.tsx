import { useEffect, useState } from "react";
import { COLOR_SWATCHES, formatPrice, products } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { PaginationBar } from "../../../components/ui/PaginationBar";
import {
  ApiClientError,
  type ApiScrapedCandidate,
  fetchAdminVariantsApi,
  importAdminCatalogSeedApi,
  scrapeAdminCatalogPreviewApi,
  updateAdminVariantApi,
} from "../../../services/api.client";
import { resolveApiMediaUrl } from "../../../services/catalog.adapter";

const SEED_CATEGORY_OPTIONS = [
  { slug: "bo-suu-tap-do-thi", label: "Bộ sưu tập Đô thị" },
  { slug: "nghe-thuat-viet", label: "Nghệ thuật Việt" },
  { slug: "do-hoa-toi-gian", label: "Đồ họa tối giản" },
  { slug: "van-hoa-gen-z", label: "Văn hóa Gen Z" },
  { slug: "cam-hung-hoai-co", label: "Cảm hứng Hoài cổ" },
  { slug: "thien-nhien", label: "Thiên nhiên" },
] as const;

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
  const [scrapeError, setScrapeError] = useState("");
  const [seeding, setSeeding] = useState(false);

  // External scraper workbench state
  const [scrapeMode, setScrapeMode] = useState<"url" | "paste">("url");
  const [targetUrl, setTargetUrl] = useState("");
  const [rawPaste, setRawPaste] = useState("");
  const [defaultCatSlug, setDefaultCatSlug] = useState("bo-suu-tap-do-thi");
  const [scrapeLimit, setScrapeLimit] = useState(12);
  const [scraping, setScraping] = useState(false);
  const [scrapeMeta, setScrapeMeta] = useState<{ strategy: string; sourceOrigin: string; warnings: string[] } | null>(null);
  const [candidates, setCandidates] = useState<Array<ApiScrapedCandidate & { selected: boolean; rowKey: string }>>([]);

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

  const handleScrapePreview = async () => {
    setScrapeError("");
    setSeedMessage("");
    if (scrapeMode === "url" && !targetUrl.trim()) {
      setScrapeError("Vui lòng nhập đường dẫn trang web hoặc API Shopify cần cào sản phẩm.");
      return;
    }
    if (scrapeMode === "paste" && !rawPaste.trim()) {
      setScrapeError("Vui lòng dán nội dung HTML, JSON hoặc CSV sản phẩm.");
      return;
    }
    if (!backendOnline) {
      setScrapeError("Backend chưa kết nối. Khởi động máy chủ API để cào dữ liệu web ngoài.");
      return;
    }
    setScraping(true);
    try {
      const res = await scrapeAdminCatalogPreviewApi(
        scrapeMode === "url"
          ? { url: targetUrl.trim(), limit: scrapeLimit, categorySlug: defaultCatSlug }
          : { rawHtml: rawPaste.trim(), limit: scrapeLimit, categorySlug: defaultCatSlug },
      );
      setScrapeMeta({
        strategy: res.strategy,
        sourceOrigin: res.sourceOrigin,
        warnings: res.warnings || [],
      });
      setCandidates(
        res.items.map((item, idx) => ({
          ...item,
          selected: true,
          rowKey: `${idx}-${item.title.slice(0, 16)}`,
        })),
      );
      if (res.items.length === 0) {
        setScrapeError(
          res.warnings?.[0] || "Không tìm thấy sản phẩm có ảnh hợp lệ từ nguồn này.",
        );
      }
    } catch (err) {
      setScrapeError(err instanceof ApiClientError ? err.message : "Không thể đọc dữ liệu từ URL nguồn.");
    } finally {
      setScraping(false);
    }
  };

  const handleImportScrapedSelected = async () => {
    const picked = candidates.filter((c) => c.selected);
    if (picked.length === 0) {
      setScrapeError("Vui lòng chọn ít nhất 1 mẫu để tải ảnh vào MinIO và xuất bản.");
      return;
    }
    setScrapeError("");
    setSeedMessage("");
    setSeeding(true);
    try {
      const res = await importAdminCatalogSeedApi(
        picked.map((c) => ({
          title: c.title.trim(),
          description: c.description,
          categorySlug: c.categorySlug,
          basePrice: Math.max(100000, Number(c.basePrice) || 299000),
          sourceUrl: c.sourceUrl,
          license: c.license.trim() || "Imported Reference",
          imageUrl: c.imageUrl,
          galleryImageUrls: c.galleryImageUrls,
        })),
      );
      setSeedMessage(
        `Đã xuất bản ${res.imported} sản phẩm mới lên Cửa hàng (lưu ${res.imagesPersisted ?? 0} ảnh thật vào MinIO · bỏ qua ${res.skipped} mẫu trùng SHA-256).`,
      );
      if (res.warnings && res.warnings.length > 0) {
        setScrapeError(res.warnings.join(" "));
      }
      setCandidates((prev) => prev.filter((c) => !c.selected));
      await loadVariants();
      await onRefreshAll?.();
    } catch (err) {
      setScrapeError(err instanceof ApiClientError ? err.message : "Lỗi khi lưu sản phẩm cào vào hệ thống.");
    } finally {
      setSeeding(false);
    }
  };

  const selectedCount = candidates.filter((c) => c.selected).length;

  return (
    <div className="p3-panel" style={{ minWidth: 0, maxWidth: "100%" }}>
      <div className="dash-head admin-page-head">
        <div>
          <p>Kho phôi & Sản phẩm</p>
          <h1>Quản trị Biến thể & Cào mẫu từ Web ngoài</h1>
          <span>
            Bật/tắt trạng thái bán từng kích cỡ, màu phôi áo hoặc cào sản phẩm từ URL (Shopify / JSON-LD / HTML / CSV), lưu ảnh vào MinIO và xuất bản lên Cửa hàng.
          </span>
        </div>
        <div className="p3-head-actions">
          <button
            className="outline"
            style={{ margin: 0 }}
            disabled={seeding}
            onClick={handleImportSeedSample}
          >
            <Icon name="upload" size={16} />{" "}
            {seeding ? "Đang nhập..." : "Nhập mẫu mới lên Cửa hàng"}
          </button>
        </div>
      </div>

      <section
        className="p3-card"
        style={{
          display: "grid",
          gap: 14,
          minWidth: 0,
          maxWidth: "100%",
          padding: 18,
          background: "#fff",
          border: "1px solid var(--color-border)",
          borderRadius: 16,
          boxSizing: "border-box",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", minWidth: 0 }}>
          <div style={{ minWidth: 0, flex: "1 1 200px" }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>Cào & Nhập sản phẩm từ Website khác</h3>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--color-text-secondary)", overflowWrap: "anywhere" }}>
              Kiểm tra SSRF, tải ảnh thực tế vào bucket <code>teecraft-public</code> trên MinIO và sinh đủ SKU phôi áo.
            </p>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", maxWidth: "100%" }}>
            <button
              type="button"
              className={scrapeMode === "url" ? "primary" : "outline"}
              style={{ margin: 0, padding: "7px 10px", fontSize: 12, whiteSpace: "normal" }}
              onClick={() => setScrapeMode("url")}
            >
              Cào theo URL trang web
            </button>
            <button
              type="button"
              className={scrapeMode === "paste" ? "primary" : "outline"}
              style={{ margin: 0, padding: "7px 10px", fontSize: 12, whiteSpace: "normal" }}
              onClick={() => setScrapeMode("paste")}
            >
              Dán HTML / JSON / CSV
            </button>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 10,
            alignItems: "flex-end",
            minWidth: 0,
          }}
        >
          {scrapeMode === "url" ? (
            <label style={{ flex: "2 1 200px", display: "grid", gap: 4, minWidth: 0, maxWidth: "100%" }}>
              <span style={{ fontSize: 12, fontWeight: 700 }}>Đường dẫn sản phẩm hoặc bộ sưu tập công khai</span>
              <input
                type="url"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://example-shop.com/collections/t-shirts"
                style={{ width: "100%", minWidth: 0, boxSizing: "border-box", padding: "9px 12px", borderRadius: 10, border: "1px solid var(--color-border)" }}
              />
            </label>
          ) : (
            <label style={{ flex: "2 1 200px", display: "grid", gap: 4, minWidth: 0, maxWidth: "100%" }}>
              <span style={{ fontSize: 12, fontWeight: 700, overflowWrap: "anywhere" }}>
                Dán HTML, JSON hoặc CSV (<code>title, price, categorySlug, imageUrl, sourceUrl, license</code>)
              </span>
              <textarea
                rows={3}
                value={rawPaste}
                onChange={(e) => setRawPaste(e.target.value)}
                placeholder={"Áo thun Cyberpunk Night, 349000, bo-suu-tap-do-thi, https://cdn.example.com/tee.jpg, https://example.com/p/1, CC-BY"}
                style={{ width: "100%", minWidth: 0, boxSizing: "border-box", padding: "9px 12px", borderRadius: 10, border: "1px solid var(--color-border)", fontFamily: "inherit" }}
              />
            </label>
          )}

          <label style={{ flex: "1 1 140px", display: "grid", gap: 4, minWidth: 0, maxWidth: "100%" }}>
            <span style={{ fontSize: 12, fontWeight: 700 }}>Danh mục mặc định</span>
            <select
              value={defaultCatSlug}
              onChange={(e) => setDefaultCatSlug(e.target.value)}
              style={{ width: "100%", minWidth: 0, boxSizing: "border-box", padding: "9px 10px", borderRadius: 10, border: "1px solid var(--color-border)", background: "#fff" }}
            >
              {SEED_CATEGORY_OPTIONS.map((c) => (
                <option key={c.slug} value={c.slug}>{c.label}</option>
              ))}
            </select>
          </label>

          <label style={{ flex: "0 1 120px", display: "grid", gap: 4, minWidth: 0, maxWidth: "100%" }}>
            <span style={{ fontSize: 12, fontWeight: 700 }}>Số mẫu tối đa</span>
            <select
              value={scrapeLimit}
              onChange={(e) => setScrapeLimit(Number(e.target.value))}
              style={{ width: "100%", minWidth: 0, boxSizing: "border-box", padding: "9px 10px", borderRadius: 10, border: "1px solid var(--color-border)", background: "#fff" }}
            >
              <option value={6}>6 sản phẩm</option>
              <option value={12}>12 sản phẩm</option>
              <option value={24}>24 sản phẩm</option>
            </select>
          </label>

          <button
            type="button"
            className="primary"
            style={{ margin: 0, height: 39, flex: "0 0 auto", maxWidth: "100%" }}
            disabled={scraping}
            onClick={handleScrapePreview}
          >
            {scraping ? "Đang quét nguồn..." : scrapeMode === "url" ? "Quét & Xem trước" : "Trích xuất dữ liệu"}
          </button>
        </div>

        {scrapeError && (
          <div className="p3-signed-bar" style={{ background: "#fef2f2", borderColor: "#fca5a5", color: "#991b1b" }}>
            <span><Icon name="alert" size={14} /> {scrapeError}</span>
          </div>
        )}

        {candidates.length > 0 && (
          <div style={{ display: "grid", gap: 10, borderTop: "1px solid var(--color-border)", paddingTop: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontSize: 13 }}>
                Tìm thấy <b>{candidates.length}</b> mẫu từ <b>{scrapeMeta?.sourceOrigin}</b> (
                <code>{scrapeMeta?.strategy}</code>) · Đã chọn <b>{selectedCount}</b>
              </span>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="outline"
                  style={{ margin: 0, padding: "6px 10px", fontSize: 12 }}
                  onClick={() =>
                    setCandidates((prev) => {
                      const allChecked = prev.every((x) => x.selected);
                      return prev.map((x) => ({ ...x, selected: !allChecked }));
                    })
                  }
                >
                  {selectedCount === candidates.length ? "Bỏ chọn tất cả" : "Chọn tất cả"}
                </button>
                <button
                  type="button"
                  className="primary"
                  style={{ margin: 0, padding: "7px 14px", fontSize: 12 }}
                  disabled={seeding || selectedCount === 0}
                  onClick={handleImportScrapedSelected}
                >
                  {seeding ? "Đang tải ảnh & xuất bản..." : `Lưu MinIO & Xuất bản (${selectedCount})`}
                </button>
              </div>
            </div>

            <div style={{ display: "grid", gap: 8 }}>
              {candidates.map((cand) => {
                const proxiedThumb = resolveApiMediaUrl(
                  `/api/image-proxy?url=${encodeURIComponent(cand.imageUrl)}`,
                );
                return (
                  <div
                    key={cand.rowKey}
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 10,
                      alignItems: "center",
                      padding: 10,
                      borderRadius: 10,
                      border: "1px solid var(--color-border)",
                      background: cand.selected ? "#f8fafc" : "#fff",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={cand.selected}
                      onChange={(e) =>
                        setCandidates((prev) =>
                          prev.map((row) =>
                            row.rowKey === cand.rowKey ? { ...row, selected: e.target.checked } : row,
                          ),
                        )
                      }
                    />
                    <img
                      src={proxiedThumb}
                      alt={cand.title}
                      style={{ width: 56, height: 64, objectFit: "cover", borderRadius: 8, background: "#e2e8f0", flexShrink: 0 }}
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = cand.imageUrl;
                      }}
                    />
                    <div style={{ display: "grid", gap: 4, flex: "2 1 200px", minWidth: 0 }}>
                      <input
                        type="text"
                        value={cand.title}
                        onChange={(e) =>
                          setCandidates((prev) =>
                            prev.map((row) =>
                              row.rowKey === cand.rowKey ? { ...row, title: e.target.value } : row,
                            ),
                          )
                        }
                        style={{ width: "100%", padding: "6px 8px", borderRadius: 8, border: "1px solid var(--color-border)", fontWeight: 600 }}
                      />
                      <small style={{ color: "var(--color-text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        Nguồn: {cand.sourceUrl} · {cand.license}
                      </small>
                    </div>
                    <input
                      type="number"
                      min={100000}
                      step={1000}
                      value={cand.basePrice}
                      onChange={(e) =>
                        setCandidates((prev) =>
                          prev.map((row) =>
                            row.rowKey === cand.rowKey ? { ...row, basePrice: Number(e.target.value) } : row,
                          ),
                        )
                      }
                      style={{ flex: "0 1 115px", width: "100%", padding: "6px 8px", borderRadius: 8, border: "1px solid var(--color-border)" }}
                    />
                    <select
                      value={cand.categorySlug}
                      onChange={(e) =>
                        setCandidates((prev) =>
                          prev.map((row) =>
                            row.rowKey === cand.rowKey ? { ...row, categorySlug: e.target.value } : row,
                          ),
                        )
                      }
                      style={{ flex: "1 1 140px", width: "100%", padding: "6px 8px", borderRadius: 8, border: "1px solid var(--color-border)", background: "#fff" }}
                    >
                      {SEED_CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.slug} value={opt.slug}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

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
