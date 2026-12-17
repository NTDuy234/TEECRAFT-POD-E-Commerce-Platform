import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import type { Product } from "../../../data/products.mock";
import { COLOR_SWATCHES, formatPrice, photos, products as baseProducts } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { Modal } from "../../../components/ui/Modal";

const Shirt3DViewer = lazy(() =>
  import("../../../components/commerce/Shirt3DViewer").then((m) => ({ default: m.Shirt3DViewer })),
);
import { buildGarmentFlatlayUrl } from "../../../components/commerce/shirtArtworks";
import {
  ALL_FABRIC_OPTIONS,
  computeGarmentUnitPrice,
  FABRIC_LINES,
  FIT_GENDERS,
  GARMENT_CATALOG,
  GARMENT_CATEGORIES,
  SIZE_PRICE_DELTAS,
  type FabricLineId,
  type FitGender,
  type GarmentCategory,
  type GarmentSilhouette,
  getGarmentSpec,
} from "../../../components/commerce/shirtTypes";
import { ProductCard } from "../../../components/commerce/ProductCard";
import {
  type ApiProductReview,
  ApiClientError,
  fetchShopProductDetailApi,
  submitProductReviewApi,
} from "../../../services/api.client";
import { resolveApiMediaUrl } from "../../../services/catalog.adapter";

function GarmentMiniIcon({ garment }: { garment: GarmentSilhouette }) {
  const paths: Record<GarmentSilhouette, string> = {
    "crew-tee": "M8 4h8l4 4-2.5 3-1.5-1.2V20H8V9.8L6.5 11 4 8l4-4zm2 0a2 2 0 0 0 4 0",
    "oversize-tee": "M7 4h10l5 5-3 3.5-2-1.5V20H7V11l-2 1.5L2 9l5-5zm3 0a2 2 0 0 0 4 0",
    "long-sleeve": "M8 4h8l5 6-2 9h-2.5l-.5-7v8H8v-8l-.5 7H5l-2-9 5-6z",
    "heavy-boxy": "M7 3.5h10l5 4.5-2.5 4H17v8H7v-8H4.5L2 8l5-4.5z",
    hoodie: "M9 3c1.5-1.5 4.5-1.5 6 0l5 6.5-2 9.5h-2.5l-.5-6.5V20H9v-7.5L8.5 19H6L4 9.5 9 3zm1 9.5h4",
    sweatshirt: "M8 4h8l5 6.5-2 9h-2.5l-.5-7V20H8v-7.5l-.5 7H5l-2-9L8 4zm2.5 1h3l-1.5 2-1.5-2z",
    "zip-hoodie": "M9 3c1.5-1.5 4.5-1.5 6 0l5 6.5-2 9.5h-2.5l-.5-6.5V20H9v-7.5L8.5 19H6L4 9.5 9 3zm3 2.5V20",
    bomber: "M8 4.5h8l5 6-2 8.5h-2.5l-.5-6.5V20H8v-7.5L7.5 19H5l-2-8.5 5-6zm4 .5V20M7.5 18.5h9",
    coach: "M8 4h8l5 6-2 9h-2.5l-.5-7V20H8v-8l-.5 7H5l-2-9 5-6zm4 2v14M9 4l3 2.5L15 4",
  };
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path d={paths[garment]} />
    </svg>
  );
}

export function Detail({
  product,
  catalogProducts = baseProducts,
  backendOnline = false,
  loggedIn = false,
  liked = false,
  wishlistIds = [],
  onToggleWishlist,
  onRequireLogin,
  onAdd,
  onSelect,
}: {
  product: Product;
  catalogProducts?: Product[];
  backendOnline?: boolean;
  loggedIn?: boolean;
  liked?: boolean;
  wishlistIds?: string[];
  onToggleWishlist?: (uiProductId: number, apiProductId?: string) => void;
  onRequireLogin?: () => void;
  onAdd: (payload: {
    productId: number;
    color: string;
    colorHex: string;
    size: string;
    printSide: "Mặt trước" | "Mặt sau";
    blankStyle: string;
    garmentKey?: GarmentSilhouette;
    fabricKey?: FabricLineId;
    genderFit?: FitGender;
    unitPrice?: number;
    quantity: number;
  }) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string } | void;
  onSelect: (id: number, prodObj?: Product) => void;
}) {
  const initialGarment = (GARMENT_CATALOG.find((g) => g.id === product.garmentKey)?.id ||
    "crew-tee") as GarmentSilhouette;
  const initialSpec = getGarmentSpec(initialGarment);

  const [activeCategory, setActiveCategory] = useState<GarmentCategory>(initialSpec.category);
  const [garment, setGarment] = useState<GarmentSilhouette>(initialGarment);
  const [gender, setGender] = useState<FitGender>("Unisex");
  const [fabricId, setFabricId] = useState<FabricLineId>(initialSpec.defaultFabric);
  const [color, setColor] = useState<string>(COLOR_SWATCHES[0].name);
  const [colorHex, setColorHex] = useState<string>(COLOR_SWATCHES[0].hex);
  const [printSide, setPrintSide] = useState<"Mặt trước" | "Mặt sau">("Mặt trước");
  const [size, setSize] = useState("L");
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [addError, setAddError] = useState("");
  const [copied, setCopied] = useState(false);
  const [sizeModalOpen, setSizeModalOpen] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [customUploadName, setCustomUploadName] = useState("");
  const [customArtworkSrc, setCustomArtworkSrc] = useState<string | null>(null);
  const customFileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<"desc" | "details" | "policy" | "reviews">("desc");
  const [activeThumb, setActiveThumb] = useState(0);
  const [previewMode, setPreviewMode] = useState<"3d" | "photo">("3d");

  // Real reviews & scraped media from Postgres
  const [reviews, setReviews] = useState<ApiProductReview[]>([]);
  const [ratingAvg, setRatingAvg] = useState<number>(Number(product.rating || 4.9));
  const [reviewCount, setReviewCount] = useState<number>(Number(product.reviewCount || 0));
  const [detailExtraImages, setDetailExtraImages] = useState<string[]>(product.extraImages || []);
  const [detailDescription, setDetailDescription] = useState<string>(product.description || "");
  const [detailLicense, setDetailLicense] = useState<string>(product.license || "");
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [newRating, setNewRating] = useState(5);
  const [newComment, setNewComment] = useState("");
  const [reviewNotice, setReviewNotice] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    setCustomArtworkSrc(null);
    setCustomUploadName("");
    setActiveThumb(0);
    setDetailExtraImages(product.extraImages || []);
    setDetailDescription(product.description || "");
    setDetailLicense(product.license || "");
  }, [product.id, product.apiProductId, product.extraImages, product.description, product.license]);

  useEffect(() => {
    if (!backendOnline || !product.apiProductId) {
      setReviews([]);
      return;
    }
    let active = true;
    setReviewsLoading(true);
    fetchShopProductDetailApi(product.apiProductId)
      .then((res) => {
        if (!active) return;
        setReviews(res.reviews || []);
        const revCount = Number(res.review_count || (res.reviews || []).length);
        if (revCount > 0) {
          setRatingAvg(Number(res.rating_avg || 5));
          setReviewCount(revCount);
        }
        if (res.description) setDetailDescription(res.description);
        if (res.license) setDetailLicense(res.license);
        if (Array.isArray(res.extra_images) && res.extra_images.length > 0) {
          setDetailExtraImages(res.extra_images);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setReviewsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [backendOnline, product.apiProductId]);

  const handleReviewSubmit = async () => {
    setReviewError("");
    setReviewNotice("");
    if (!loggedIn) {
      onRequireLogin?.();
      return;
    }
    if (!product.apiProductId) {
      setReviewError("Sản phẩm này chưa kết nối đánh giá trực tuyến.");
      return;
    }
    if (newComment.trim().length < 5) {
      setReviewError("Vui lòng nhập nhận xét tối thiểu 5 ký tự.");
      return;
    }
    setSubmittingReview(true);
    try {
      const res = await submitProductReviewApi(product.apiProductId, {
        rating: newRating,
        comment: newComment.trim(),
      });
      setReviews(res.items);
      setRatingAvg(res.ratingAvg);
      setReviewCount(res.reviewCount);
      setNewComment("");
      setReviewNotice("Đã lưu đánh giá của bạn cho thiết kế này!");
    } catch (err) {
      setReviewError(
        err instanceof ApiClientError ? err.message : "Không thể gửi đánh giá sản phẩm.",
      );
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleCustomImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCustomArtworkSrc(reader.result);
        setCustomUploadName(file.name);
        setPreviewMode("3d");
      }
    };
    reader.readAsDataURL(file);
  };

  const garmentSpec = getGarmentSpec(garment);
  const fabricSpec = FABRIC_LINES[fabricId];
  const categoryItems = GARMENT_CATALOG.filter((g) => g.category === activeCategory);
  const computedUnitPrice = computeGarmentUnitPrice(product.price, garment, fabricId, size);
  const optionDelta = computedUnitPrice - product.price;

  const activeArtworkUrl = customArtworkSrc || product.image;

  const flatlayUrl = useMemo(
    () => buildGarmentFlatlayUrl(garment, colorHex, product.name, printSide),
    [garment, colorHex, product.name, printSide],
  );

  const resolvedExtraImages = useMemo(
    () =>
      detailExtraImages
        .map((url) => resolveApiMediaUrl(url))
        .filter((url) => Boolean(url) && url !== activeArtworkUrl),
    [detailExtraImages, activeArtworkUrl],
  );

  const gallery =
    resolvedExtraImages.length > 0
      ? [activeArtworkUrl, ...resolvedExtraImages, flatlayUrl].slice(0, 5)
      : [
          activeArtworkUrl,
          photos[(product.id + 1) % photos.length],
          photos[(product.id + 2) % photos.length],
          flatlayUrl,
        ];

  const handleSelectCategory = (cat: GarmentCategory) => {
    setActiveCategory(cat);
    const first = GARMENT_CATALOG.find((g) => g.category === cat);
    if (first) {
      setGarment(first.id);
      setFabricId(first.defaultFabric);
    }
    setPreviewMode("3d");
  };

  const handleSelectGarment = (id: GarmentSilhouette) => {
    const spec = getGarmentSpec(id);
    setGarment(id);
    setActiveCategory(spec.category);
    setFabricId(spec.defaultFabric);
    setPreviewMode("3d");
  };

  const sameArtist = catalogProducts
    .filter((item) => item.id !== product.id && item.designer === product.designer)
    .concat(catalogProducts.filter((item) => item.id !== product.id && item.designer !== product.designer))
    .slice(0, 4);

  return (
    <main className="detail-page">
      <div className="breadcrumbs">
        Cửa hàng / {product.category} / <b>{product.name}</b>
      </div>

      <div className="detail-layout tf-pdp-layout">
        <div>
          <div className="tf-pdp-gallery-grid">
            <div className="tf-pdp-float-actions">
              <button
                aria-label="Chia sẻ sản phẩm"
                title="Sao chép liên kết"
                onClick={() => {
                  navigator.clipboard?.writeText(window.location.href).catch(() => {});
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1600);
                }}
              >
                <Icon name={copied ? "check" : "upload"} size={17} />
              </button>
              <button
                aria-label={liked ? "Bỏ yêu thích" : "Yêu thích"}
                aria-pressed={liked}
                className={liked ? "liked" : ""}
                style={liked ? { color: "#e11d48", background: "#fff1f2" } : undefined}
                onClick={() => onToggleWishlist?.(product.id, product.apiProductId)}
              >
                <Icon name="heart" size={17} />
              </button>
            </div>

            <div className="main-photo tf-main-photo tc-pdp-mockup-stage">
              {previewMode === "3d" ? (
                <Suspense
                  fallback={
                    <div
                      style={{
                        display: "grid",
                        placeItems: "center",
                        height: "100%",
                        minHeight: 360,
                        color: "var(--color-text-secondary)",
                        fontSize: 14,
                      }}
                    >
                      Đang tải mô hình áo 3D Studio...
                    </div>
                  }
                >
                  <Shirt3DViewer
                    shirtColor={colorHex}
                    garment={garment}
                    gender={gender}
                    fabricId={fabricId}
                    artwork={{
                      id: product.id,
                      name: customUploadName || product.name,
                      category: product.category,
                      designer: product.designer,
                      imageSrc: activeArtworkUrl,
                    }}
                    printSide={printSide}
                  />
                </Suspense>
              ) : (
                <img src={gallery[activeThumb] || activeArtworkUrl} alt={`${garmentSpec.label} ${product.name}`} />
              )}
              <div className="tc-mockup-overlay-pill">
                <i style={{ backgroundColor: colorHex }} />
                <span>
                  {previewMode === "3d" ? "3D Studio" : activeThumb === gallery.length - 1 ? "Bản vẽ 2D" : "Ảnh mẫu"} · {garmentSpec.label} · {color} · {printSide}
                </span>
              </div>
            </div>
          </div>

          <div className="tc-pdp-side-switch">
            <span>Vùng in &amp; Ướm áo:</span>
            <div>
              <button
                className={previewMode === "photo" ? "active" : ""}
                onClick={() => {
                  if (activeThumb >= gallery.length - 1) setActiveThumb(0);
                  setPreviewMode("photo");
                }}
              >
                Ảnh mẫu
              </button>
              <button
                className={previewMode === "3d" ? "active" : ""}
                onClick={() => setPreviewMode("3d")}
              >
                Xem 3D 360°
              </button>
              {(["Mặt trước", "Mặt sau"] as const).map((side) => (
                <button
                  key={side}
                  className={printSide === side ? "active" : ""}
                  onClick={() => {
                    setPrintSide(side);
                    setPreviewMode("3d");
                  }}
                >
                  {side === "Mặt trước" ? "In mặt trước" : "In mặt sau"}
                </button>
              ))}
            </div>
          </div>

          <div className="tf-thumbs-row">
            {gallery.map((src, i) => (
              <button
                key={i}
                className={activeThumb === i && previewMode === "photo" ? "active" : ""}
                onClick={() => {
                  setActiveThumb(i);
                  setPreviewMode("photo");
                }}
              >
                <img src={src} alt={`Góc xem ${i + 1} áo ${product.name}`} />
              </button>
            ))}
          </div>

          <div className="tf-artist-support-card">
            <Icon name="star" size={18} />
            <div>
              <b>Sáng tạo bởi người hiểu bạn</b>
              <span>
                Ủng hộ họa sĩ độc lập <b>{product.designer}</b> · Phôi <b>{garmentSpec.label}</b> ·{" "}
                {fabricSpec.label}.
              </span>
            </div>
          </div>
        </div>

        <div className="detail-info tf-buy-box">
          <div className="tf-pdp-top-meta">
            <span className="tf-artist-credit">
              <Icon name="edit" size={15} /> bởi {product.designer}
            </span>
            <span className="tf-top-seller-badge">
              ★ {ratingAvg.toFixed(1)} ({reviewCount} đánh giá) · Đã bán {product.soldCount ?? product.sold}
            </span>
          </div>

          <h1>{product.name}</h1>

          <div className="tf-price-row tf-pdp-price">
            <strong className="tf-sale-price">{formatPrice(computedUnitPrice)}</strong>
            <span className="tf-regular-price">{formatPrice(computedUnitPrice + 60000)}</span>
            {optionDelta > 0 && (
              <small style={{ color: "var(--color-text-secondary)", fontSize: 12 }}>
                (Gồm phụ phí phôi/vải/size +{formatPrice(optionDelta)})
              </small>
            )}
          </div>

          <div className="tf-option-block">
            <div className="tf-pdp-type-links" role="tablist" aria-label="Nhóm phôi áo">
              {GARMENT_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={activeCategory === cat}
                  className={activeCategory === cat ? "active" : ""}
                  onClick={() => handleSelectCategory(cat)}
                >
                  {cat} {cat === "Áo khoác" ? "(3 mẫu)" : ""} ▾
                </button>
              ))}
            </div>
            <div className="fit-pill-list tf-fit-grid-3col">
              {categoryItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={garment === item.id ? "active" : ""}
                  onClick={() => handleSelectGarment(item.id)}
                >
                  <GarmentMiniIcon garment={item.id} />
                  <span>
                    <b>{item.label}</b>
                    <small>{item.shortNote}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="tf-select-pair">
            <div>
              <label>Giới tính / Form</label>
              <select
                className="tf-teal-select"
                value={gender}
                onChange={(e) => {
                  setGender(e.target.value as FitGender);
                  setPreviewMode("3d");
                }}
              >
                {FIT_GENDERS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label>Dòng phôi áo &amp; Vải</label>
              <select
                className="tf-teal-select"
                value={fabricId}
                onChange={(e) => {
                  setFabricId(e.target.value as FabricLineId);
                  setPreviewMode("3d");
                }}
              >
                {ALL_FABRIC_OPTIONS.map((fb) => (
                  <option key={fb.id} value={fb.id}>
                    {fb.label}
                    {fb.retailDelta > 0 ? ` (+${formatPrice(fb.retailDelta)})` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="selector">
            <label>
              <span>
                Màu sắc phôi áo: <b>{color}</b>
              </span>
            </label>
            <div className="color-list tf-pdp-swatches">
              {COLOR_SWATCHES.map((c) => (
                <button
                  aria-label={c.name}
                  className={color === c.name ? "active" : ""}
                  onClick={() => {
                    setColor(c.name);
                    setColorHex(c.hex);
                    setPreviewMode("3d");
                  }}
                  key={c.name}
                  style={{ background: c.hex }}
                />
              ))}
            </div>
          </div>

          <div className="selector">
            <label>
              <span>
                Kích thước: <b>{size}</b>
              </span>
              <button
                style={{ color: "var(--brand-primary-ink)", fontWeight: 700 }}
                onClick={() => setSizeModalOpen(true)}
              >
                Mở bảng kích thước
              </button>
            </label>
            <div className="tf-size-pills">
              {["S", "M", "L", "XL", "2XL", "3XL"].map((s) => (
                <button className={size === s ? "active" : ""} onClick={() => setSize(s)} key={s}>
                  {s}
                  {(SIZE_PRICE_DELTAS[s] || 0) > 0 ? ` (+${Math.round(SIZE_PRICE_DELTAS[s] / 1000)}k)` : ""}
                </button>
              ))}
            </div>
          </div>

          {addError && (
            <div className="tc-alert-banner danger" style={{ marginBottom: 12 }}>
              <Icon name="alert" size={16} />
              <span>{addError}</span>
            </div>
          )}

          <div className="tf-cart-action-row">
            <div className="qty">
              <button onClick={() => setQuantity(Math.max(1, quantity - 1))}>−</button>
              <b>{quantity}</b>
              <button onClick={() => setQuantity(Math.min(99, quantity + 1))}>+</button>
            </div>
            <button
              className="add-main"
              onClick={async () => {
                setAddError("");
                const result = await onAdd({
                  productId: product.id,
                  color,
                  colorHex,
                  size,
                  printSide,
                  blankStyle: `${garmentSpec.label} (${gender}) · ${fabricSpec.label}`,
                  garmentKey: garment,
                  fabricKey: fabricId,
                  genderFit: gender,
                  unitPrice: computedUnitPrice,
                  quantity,
                });
                if (result && !result.ok) {
                  setAddError(result.error || "Không thể thêm vào giỏ hàng.");
                  return;
                }
                setAdded(true);
                setTimeout(() => setAdded(false), 1800);
              }}
            >
              {added ? (
                <>
                  <Icon name="check" /> Đã thêm vào giỏ hàng
                </>
              ) : (
                <>
                  <Icon name="bag" /> Thêm vào giỏ hàng
                </>
              )}
            </button>
          </div>

          <button className="tc-phase2-teaser-btn" onClick={() => setUploadModalOpen(true)}>
            <span>
              <Icon name="upload" size={16} />{" "}
              {customArtworkSrc
                ? `Đang ướm ảnh: ${customUploadName}`
                : "Ướm thử ảnh cá nhân lên áo 3D"}
            </span>
            <em className="phase2-badge">{customArtworkSrc ? "Đang bật 3D" : "Xem thử 3D"}</em>
          </button>

          <div className="tc-pdp-policy-box">
            <Icon name="alert" size={16} />
            <div>
              <b>Chính sách đổi trả POD 7 ngày</b>
              <p>
                Hỗ trợ hoàn tiền hoặc in lại trong 7 ngày nếu lỗi in ấn, sai mẫu hoặc hư hỏng vận
                chuyển. Không áp dụng đổi trả vì đổi ý hoặc chọn nhầm size.
              </p>
            </div>
          </div>

          <div className="tf-pdp-tabs">
            <div className="tf-pdp-tab-head">
              <button
                className={activeTab === "desc" ? "active" : ""}
                onClick={() => setActiveTab("desc")}
              >
                Mô tả
              </button>
              <button
                className={activeTab === "details" ? "active" : ""}
                onClick={() => setActiveTab("details")}
              >
                Chất liệu & Phôi áo
              </button>
              <button
                className={activeTab === "reviews" ? "active" : ""}
                onClick={() => setActiveTab("reviews")}
              >
                Đánh giá ({reviewCount})
              </button>
              <button
                className={activeTab === "policy" ? "active" : ""}
                onClick={() => setActiveTab("policy")}
              >
                Đổi trả 7 ngày
              </button>
            </div>

            {activeTab === "desc" && (
              <div className="tf-pdp-tab-body">
                <p>
                  <b>{product.name}</b> được in trên phôi <b>{garmentSpec.label}</b> (phom{" "}
                  <b>{gender}</b> · {fabricSpec.label}).{" "}
                  {detailDescription || product.description || fabricSpec.description} Tác phẩm bởi{" "}
                  <b>{product.designer}</b>
                  {detailLicense ? ` · Nguồn/Bản quyền: ${detailLicense}` : ""}.
                </p>
              </div>
            )}

            {activeTab === "details" && (
              <div className="tf-pdp-tab-body">
                <ul>
                  {garmentSpec.materialSpecs.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                  <li>Chất vải đang chọn: {fabricSpec.label} — {fabricSpec.description}</li>
                </ul>
              </div>
            )}

            {activeTab === "reviews" && (
              <div className="tf-pdp-tab-body" style={{ display: "grid", gap: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <strong>
                    ★ {ratingAvg.toFixed(1)} / 5.0 · {reviewCount} đánh giá thực tế
                  </strong>
                  {reviewsLoading && <small>Đang tải đánh giá...</small>}
                </div>

                {reviews.length === 0 && !reviewsLoading ? (
                  <p style={{ color: "var(--color-text-secondary)", margin: 0 }}>
                    Chưa có bình luận chi tiết cho mẫu này. Hãy là người đầu tiên chia sẻ trải nghiệm!
                  </p>
                ) : (
                  <div style={{ display: "grid", gap: 10 }}>
                    {reviews.map((rev) => (
                      <div
                        key={rev.review_id}
                        style={{
                          padding: 10,
                          border: "1px solid var(--color-border)",
                          borderRadius: 10,
                          background: "#fafafa",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                          <span>
                            <b>{rev.author_name}</b>{" "}
                            <span style={{ color: "#f59e0b" }}>
                              {"★".repeat(rev.rating)}
                              {"☆".repeat(Math.max(0, 5 - rev.rating))}
                            </span>
                          </span>
                          <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>
                            {rev.verified_purchase && (
                              <span
                                style={{
                                  background: "#dcfce7",
                                  color: "#15803d",
                                  padding: "2px 6px",
                                  borderRadius: 999,
                                  marginRight: 6,
                                  fontWeight: 600,
                                }}
                              >
                                Đã mua hàng
                              </span>
                            )}
                            {new Date(rev.created_at).toLocaleDateString("vi-VN")}
                          </span>
                        </div>
                        <p style={{ margin: "6px 0 0", fontSize: 13.5 }}>{rev.comment}</p>
                      </div>
                    ))}
                  </div>
                )}

                <div
                  style={{
                    borderTop: "1px solid var(--color-border)",
                    paddingTop: 12,
                    display: "grid",
                    gap: 8,
                  }}
                >
                  <b>Viết đánh giá của bạn</b>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setNewRating(star)}
                        style={{
                          padding: "4px 10px",
                          borderRadius: 8,
                          border: "1px solid var(--color-border)",
                          background: star <= newRating ? "#fef3c7" : "#fff",
                          color: star <= newRating ? "#d97706" : "#64748b",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {star} ★
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={3}
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder={
                      loggedIn
                        ? "Chia sẻ chất lượng vải, màu in DTG, form áo thực tế..."
                        : "Đăng nhập để gửi đánh giá cho thiết kế này..."
                    }
                    style={{ padding: 10, borderRadius: 8, border: "1px solid var(--color-border)" }}
                  />
                  {reviewError && <small style={{ color: "#dc2626" }}>{reviewError}</small>}
                  {reviewNotice && <small style={{ color: "#15803d" }}>{reviewNotice}</small>}
                  <div>
                    <button
                      type="button"
                      className="primary dark"
                      disabled={submittingReview}
                      onClick={handleReviewSubmit}
                    >
                      {submittingReview
                        ? "Đang gửi..."
                        : loggedIn
                          ? "Gửi đánh giá"
                          : "Đăng nhập để đánh giá"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "policy" && (
              <div className="tf-pdp-tab-body">
                <ul>
                  <li>Thời hạn hỗ trợ: trong vòng 7 ngày kể từ lúc giao thành công.</li>
                  <li>Trường hợp được hỗ trợ: lỗi in ấn, lem mực, rách vải, giao sai size/màu.</li>
                  <li>Không hỗ trợ đổi trả khi khách hàng đổi ý hoặc chọn nhầm kích thước.</li>
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>

      <section className="related-products">
        <div className="section-heading">
          <div>
            <p>Cùng tác giả sáng tạo</p>
            <h2>Thêm thiết kế từ {product.designer}</h2>
          </div>
        </div>
        <div className="product-grid featured">
          {sameArtist.map((item) => {
            const itemLiked =
              wishlistIds.includes(item.apiProductId || "") ||
              wishlistIds.includes(String(item.id));
            return (
              <ProductCard
                key={item.apiProductId || item.id}
                product={item}
                liked={itemLiked}
                onToggleWishlist={() => onToggleWishlist?.(item.id, item.apiProductId)}
                onSelect={() => onSelect(item.id, item)}
                onAdd={() =>
                  onAdd({
                    productId: item.id,
                    color: COLOR_SWATCHES[0].name,
                    colorHex: COLOR_SWATCHES[0].hex,
                    size: "L",
                    printSide: "Mặt trước",
                    blankStyle: `${GARMENT_CATALOG[0].label} (Unisex) · Cotton Compact 250gsm`,
                    garmentKey: "crew-tee",
                    fabricKey: "compact-250",
                    genderFit: "Unisex",
                    unitPrice: item.price,
                    quantity: 1,
                  })
                }
              />
            );
          })}
        </div>
      </section>

      <Modal open={sizeModalOpen} onClose={() => setSizeModalOpen(false)}>
        <p className="page-kicker">Hướng dẫn chọn kích thước</p>
        <h2>Bảng size {garmentSpec.label} ({gender})</h2>
        <div className="size-guide" style={{ marginTop: "12px" }}>
          <div>
            <b>Size</b>
            <b>Ngang áo</b>
            <b>Dài áo</b>
          </div>
          {[
            ["S", "50 cm", "68 cm"],
            ["M", "53 cm", "71 cm"],
            ["L", "56 cm", "74 cm"],
            ["XL", "59 cm", "77 cm"],
            ["2XL", "62 cm", "80 cm"],
            ["3XL", "65 cm", "82 cm"],
          ].map((row) => (
            <div key={row[0]}>
              {row.map((cell) => (
                <span key={cell}>{cell}</span>
              ))}
            </div>
          ))}
          <small>Sai số đo thủ công cho phép ± 2 cm. Chọn tăng 1 size nếu thích mặc rộng.</small>
        </div>
        <div className="review-dialog-actions" style={{ marginTop: "16px" }}>
          <button className="primary dark" onClick={() => setSizeModalOpen(false)}>
            Đã hiểu
          </button>
        </div>
      </Modal>

      <Modal open={uploadModalOpen} onClose={() => setUploadModalOpen(false)}>
        <span className="phase2-badge" style={{ marginBottom: "10px", display: "inline-flex" }}>
          3D Live Preview
        </span>
        <h2>Ướm thử ảnh cá nhân lên áo 3D</h2>
        <p style={{ color: "var(--color-text-secondary)", marginTop: "8px", lineHeight: 1.6 }}>
          Chọn tệp PNG/JPG từ máy để xem ngay hình ảnh trên mô hình áo 3D 360° trước khi đặt in.
          (Lưu ý: đơn đặt hàng chính thức hiện dùng mẫu đã kiểm duyệt SHTT DL-07).
        </p>
        <input
          ref={customFileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleCustomImageUpload}
          style={{ marginTop: 12, display: "block" }}
        />
        {customArtworkSrc && (
          <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 12 }}>
            <img
              src={customArtworkSrc}
              alt="Ảnh xem trước"
              style={{ width: 68, height: 68, objectFit: "cover", borderRadius: 8, border: "1px solid var(--color-border)" }}
            />
            <div>
              <b>{customUploadName}</b>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--color-text-secondary)" }}>
                Đã áp dụng lên mặt in {printSide} của mô hình 3D.
              </p>
            </div>
          </div>
        )}
        <div className="review-dialog-actions" style={{ marginTop: "16px", display: "flex", gap: 8 }}>
          {customArtworkSrc && (
            <button
              className="outline"
              onClick={() => {
                setCustomArtworkSrc(null);
                setCustomUploadName("");
                if (customFileInputRef.current) customFileInputRef.current.value = "";
              }}
            >
              Khôi phục mẫu gốc
            </button>
          )}
          <button className="primary dark" onClick={() => setUploadModalOpen(false)}>
            Xem trên áo 3D
          </button>
        </div>
      </Modal>
    </main>
  );
}
