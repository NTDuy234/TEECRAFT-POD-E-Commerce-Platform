import { useEffect, useMemo, useRef, useState } from "react";
import type { Product } from "../../../data/products.mock";
import { COLOR_SWATCHES, formatPrice, photos, products as baseProducts } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { Modal } from "../../../components/ui/Modal";
import { MockupCanvas } from "../../../components/commerce/MockupCanvas";
import { buildGarmentFlatlayUrl } from "../../../components/commerce/shirtArtworks";
import {
  ALL_FABRIC_OPTIONS,
  computeGarmentUnitPrice,
  FABRIC_LINES,
  FIT_GENDERS,
  GARMENT_CATALOG,
  type FabricLineId,
  type FitGender,
  type GarmentCategory,
  type GarmentSilhouette,
  getGarmentSpec,
} from "../../../components/commerce/shirtTypes";

const SIZE_GUIDE_ROWS = [
  ["S", "50 cm", "68 cm", "1m55 – 1m65", "48 – 56 kg"],
  ["M", "53 cm", "71 cm", "1m65 – 1m72", "57 – 65 kg"],
  ["L", "56 cm", "74 cm", "1m72 – 1m78", "66 – 74 kg"],
  ["XL", "59 cm", "77 cm", "1m78 – 1m84", "75 – 84 kg"],
  ["2XL", "62 cm", "80 cm", "1m84 – 1m90", "85 – 95 kg"],
  ["3XL", "65 cm", "82 cm", "Trên 1m88", "96 – 108 kg"],
] as const;
import { ProductCard } from "../../../components/commerce/ProductCard";
import {
  type ApiGarmentMockupResult,
  type ApiProductReview,
  ApiClientError,
  fetchAllProductGarmentMockupsApi,
  fetchProductGarmentMockupsApi,
  fetchProductReviewsApi,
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

const garmentMockupClientCache = new Map<string, ApiGarmentMockupResult>();
const preloadedGarmentImgs = new Set<string>();
const GARMENT_PREFETCH_KEYS = [
  "oversize-tee:Unisex",
  "long-sleeve:Unisex",
  "heavy-boxy:Unisex",
  "crew-tee:Nữ",
] as const;

function preloadImageUrls(urls: Array<string | null | undefined>) {
  if (typeof Image === "undefined") return;
  for (const raw of urls) {
    if (!raw || !/^https?:\/\//i.test(raw) || preloadedGarmentImgs.has(raw)) continue;
    preloadedGarmentImgs.add(raw);
    const img = new Image();
    img.decoding = "async";
    img.src = raw;
  }
}

function getGarmentCacheKey(productId: string, g: GarmentSilhouette, gen: FitGender): string {
  return `${productId}:${g}:${g === "crew-tee" && gen === "Nữ" ? "Nữ" : "Unisex"}`;
}

export function Detail({
  product,
  catalogProducts = [],
  backendOnline = false,
  loggedIn = false,
  liked = false,
  wishlistIds = [],
  onToggleWishlist,
  onRequireLogin,
  onAdd,
  onSelect,
  onSelectArtist,
  onFilterProducts,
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
    apiProductId?: string;
    productName?: string;
    productImage?: string;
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
  }, originEl?: HTMLElement | null) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string } | void;
  onSelect: (id: number, prodObj?: Product) => void;
  onSelectArtist?: (artistName: string) => void;
  onFilterProducts?: (preset: { category?: string; sort?: string; search?: string; price?: string }) => void;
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

  const [activeTab, setActiveTab] = useState<"desc" | "sizeguide" | "policy">("desc");
  const [reviewFilter, setReviewFilter] = useState<"all" | "5" | "4" | "3" | "2" | "1" | "comment">("all");
  const [relatedSlide, setRelatedSlide] = useState(0);
  const mainPhotoRef = useRef<HTMLDivElement | null>(null);
  const [activeThumb, setActiveThumb] = useState(0);
  const [thumbOverrideSrc, setThumbOverrideSrc] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<"2d" | "photo">("photo");
  const [colorMockupMap, setColorMockupMap] = useState<Record<string, string>>({});
  const [garmentOverrideMockups, setGarmentOverrideMockups] = useState<{
    defaultImage: string | null;
    colorImages: Record<string, string>;
    images: string[];
  } | null>(null);
  const [loadingGarmentPhoto, setLoadingGarmentPhoto] = useState(false);
  const [prefetchTick, setPrefetchTick] = useState(0);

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
    const nextGarment = (GARMENT_CATALOG.find((g) => g.id === product.garmentKey)?.id ||
      "crew-tee") as GarmentSilhouette;
    const nextSpec = getGarmentSpec(nextGarment);
    setGarment(nextGarment);
    setActiveCategory(nextSpec.category);
    setFabricId(nextSpec.defaultFabric);
    setGender("Unisex");
    setReviewFilter("all");
    setRelatedSlide(0);
    setActiveThumb(0);
    setThumbOverrideSrc(null);
    setPreviewMode("photo");
    setColorMockupMap({});
    setGarmentOverrideMockups(null);
  }, [product.id, product.apiProductId]);

  useEffect(() => {
    if (!backendOnline || !product.apiProductId) return;
    const pid = product.apiProductId;
    const allCached = GARMENT_PREFETCH_KEYS.every((k) =>
      garmentMockupClientCache.has(`${pid}:${k}`),
    );
    if (allCached) return;

    let active = true;
    fetchAllProductGarmentMockupsApi(pid)
      .then((res) => {
        if (!active || !res?.items) return;
        for (const [variantKey, data] of Object.entries(res.items)) {
          garmentMockupClientCache.set(`${pid}:${variantKey}`, data);
          preloadImageUrls([
            data.defaultImage,
            ...Object.values(data.colorImages || {}),
            ...(data.images || []).slice(0, 3),
          ]);
        }
        setPrefetchTick((t) => t + 1);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [backendOnline, product.apiProductId]);

  useEffect(() => {
    if (!backendOnline || !product.apiProductId) {
      setGarmentOverrideMockups(null);
      setLoadingGarmentPhoto(false);
      setPreviewMode(garment === "crew-tee" && gender !== "Nữ" ? "photo" : "2d");
      return;
    }
    if (garment === "crew-tee" && gender !== "Nữ") {
      setGarmentOverrideMockups(null);
      setLoadingGarmentPhoto(false);
      setPreviewMode("photo");
      return;
    }

    const applyMockupResult = (res: ApiGarmentMockupResult) => {
      if (res.defaultImage || res.images.length > 0 || Object.keys(res.colorImages).length > 0) {
        setGarmentOverrideMockups(res);
        setPreviewMode("photo");
        setActiveThumb(0);
        const keys = Object.keys(res.colorImages);
        if (keys.length > 0 && !res.colorImages[color]) {
          const fallbackSw = COLOR_SWATCHES.find((sw) => keys.includes(sw.name));
          if (fallbackSw) {
            setColor(fallbackSw.name);
            setColorHex(fallbackSw.hex);
          }
        }
      } else {
        setGarmentOverrideMockups(null);
        setPreviewMode("2d");
      }
    };

    const cacheKey = getGarmentCacheKey(product.apiProductId, garment, gender);
    const cached = garmentMockupClientCache.get(cacheKey);
    if (cached) {
      applyMockupResult(cached);
      setLoadingGarmentPhoto(false);
      return;
    }

    let active = true;
    setLoadingGarmentPhoto(true);
    fetchProductGarmentMockupsApi(product.apiProductId, garment, gender)
      .then((res) => {
        if (!active) return;
        garmentMockupClientCache.set(cacheKey, res);
        preloadImageUrls([
          res.defaultImage,
          ...Object.values(res.colorImages || {}),
          ...(res.images || []).slice(0, 3),
        ]);
        applyMockupResult(res);
      })
      .catch(() => {
        if (active) {
          setGarmentOverrideMockups(null);
          setPreviewMode("2d");
        }
      })
      .finally(() => {
        if (active) setLoadingGarmentPhoto(false);
      });
    return () => {
      active = false;
    };
  }, [backendOnline, product.apiProductId, garment, gender, prefetchTick]);

  useEffect(() => {
    if (!backendOnline || !product.apiProductId) {
      setReviews([]);
      return;
    }
    let active = true;
    setReviewsLoading(true);
    fetchShopProductDetailApi(product.apiProductId)
      .then((detail) => {
        if (!active) return;
        const map: Record<string, string> = {};
        let primaryColor: string | null = null;
        for (const m of detail.mockups || []) {
          if (m.image_key && /^https?:\/\//i.test(m.image_key)) {
            if (!map[m.color]) map[m.color] = m.image_key;
            if (m.is_primary && !primaryColor) primaryColor = m.color;
          }
        }
        setColorMockupMap(map);
        preloadImageUrls(Object.values(map));
        const initialColor =
          Object.entries(map).find(([, u]) => u === product.image)?.[0] ||
          primaryColor ||
          Object.keys(map)[0];
        if (initialColor) {
          const sw = COLOR_SWATCHES.find((s) => s.name === initialColor);
          if (sw) {
            setColor(sw.name);
            setColorHex(sw.hex);
          }
        }
        if (detail.description) setDetailDescription(detail.description);
        if (detail.license) setDetailLicense(detail.license);
        if (Array.isArray(detail.extra_images) && detail.extra_images.length > 0) {
          setDetailExtraImages(detail.extra_images);
        }
      })
      .catch(() => {});
    fetchProductReviewsApi(product.apiProductId)
      .then((res) => {
        if (!active) return;
        setReviews(res.items || []);
        const revCount = Number(res.reviewCount || (res.items || []).length);
        if (revCount > 0) {
          setRatingAvg(Number(res.ratingAvg || 5));
          setReviewCount(revCount);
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

  const garmentSpec = getGarmentSpec(garment);
  const fabricSpec = FABRIC_LINES[fabricId];
  const categoryItems = GARMENT_CATALOG.filter((g) => g.category === activeCategory);
  const computedUnitPrice = computeGarmentUnitPrice(product.price, garment, fabricId, size);
  const optionDelta = computedUnitPrice - product.price;

  const activeArtworkUrl = product.image;

  const flatlayUrl = useMemo(
    () => buildGarmentFlatlayUrl(garment, colorHex, product.name, printSide),
    [garment, colorHex, product.name, printSide],
  );

  const activeColorMap = useMemo(() => {
    if (
      garmentOverrideMockups &&
      (Object.keys(garmentOverrideMockups.colorImages).length > 0 || garmentOverrideMockups.defaultImage)
    ) {
      return garmentOverrideMockups.colorImages;
    }
    return colorMockupMap;
  }, [garmentOverrideMockups, colorMockupMap]);

  const realColorUrls = useMemo(() => {
    const overrideImgs = garmentOverrideMockups?.images || [];
    const urls =
      overrideImgs.length > 0
        ? overrideImgs
        : [activeArtworkUrl, ...Object.values(colorMockupMap)].filter((u) => /^https?:\/\//i.test(u));
    return Array.from(new Set(urls));
  }, [garmentOverrideMockups, activeArtworkUrl, colorMockupMap]);

  const availableSwatches = useMemo(() => {
    const keys = Object.keys(activeColorMap);
    if (keys.length === 0) return COLOR_SWATCHES;
    const filtered = COLOR_SWATCHES.filter((sw) => keys.includes(sw.name));
    return filtered.length > 0 ? filtered : COLOR_SWATCHES;
  }, [activeColorMap]);

  const gallery = realColorUrls.length > 0
    ? realColorUrls
    : [activeArtworkUrl];

  const mainDisplaySrc =
    thumbOverrideSrc ||
    activeColorMap[color] ||
    garmentOverrideMockups?.defaultImage ||
    colorMockupMap[color] ||
    gallery[activeThumb] ||
    activeArtworkUrl;

  const handleSelectGarment = (id: GarmentSilhouette) => {
    const spec = getGarmentSpec(id);
    setGarment(id);
    setActiveCategory(spec.category);
    setFabricId(spec.defaultFabric);
    setThumbOverrideSrc(null);
  };

  const sameArtist = catalogProducts
    .filter((item) => item.id !== product.id && item.designer === product.designer)
    .concat(catalogProducts.filter((item) => item.id !== product.id && item.designer !== product.designer))
    .slice(0, 12);
  const relatedPageSize = 4;
  const totalRelatedSlides = Math.max(1, Math.ceil(sameArtist.length / relatedPageSize));
  const safeRelatedSlide = Math.min(relatedSlide, totalRelatedSlides - 1);
  const visibleRelated = sameArtist.slice(
    safeRelatedSlide * relatedPageSize,
    (safeRelatedSlide + 1) * relatedPageSize,
  );

  const displayedReviews = useMemo(() => {
    if (reviewFilter === "all") return reviews;
    if (reviewFilter === "comment") return reviews.filter((r) => r.comment.trim().length > 0);
    const star = Number(reviewFilter);
    return reviews.filter((r) => r.rating === star);
  }, [reviews, reviewFilter]);

  return (
    <main className="detail-page">
      <div className="breadcrumbs">
        <button type="button" className="tc-link-inline" onClick={() => onFilterProducts?.({})}>
          Cửa hàng
        </button>{" "}
        /{" "}
        <button
          type="button"
          className="tc-link-inline"
          onClick={() => onFilterProducts?.({ category: product.category })}
        >
          {product.category}
        </button>{" "}
        / <b>{product.name}</b>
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

            <div ref={mainPhotoRef} className="main-photo tf-main-photo tc-pdp-mockup-stage">
              {previewMode === "2d" || (realColorUrls.length === 0 && !thumbOverrideSrc) ? (
                <div
                  style={{
                    display: "grid",
                    placeItems: "center",
                    width: "100%",
                    height: "100%",
                    minHeight: 360,
                    background: "#ffffff",
                    padding: 16,
                  }}
                >
                  <MockupCanvas
                    shirtColor={colorHex}
                    artworkSrc={activeArtworkUrl}
                    artworkAlt={`Ướm mẫu ${product.name} lên áo ${color}`}
                    printSide={printSide}
                    garment={garment}
                    showSafeZone={false}
                  />
                </div>
              ) : (
                <img src={mainDisplaySrc} alt={`${garmentSpec.label} ${product.name}`} />
              )}
              <div className="tc-mockup-overlay-pill">
                <i style={{ backgroundColor: colorHex }} />
                <span>
                  {loadingGarmentPhoto
                    ? "Đang tải ảnh phôi áo..."
                    : previewMode === "2d" || (realColorUrls.length === 0 && !thumbOverrideSrc)
                      ? "Mô phỏng phôi 2D"
                      : "Ảnh mẫu"}{" "}
                  | {garmentSpec.label} | {color} | {printSide}
                </span>
              </div>
            </div>
          </div>

          <div className="tc-pdp-side-switch">
            <span>Vùng in áo:</span>
            <div>
              {(["Mặt trước", "Mặt sau"] as const).map((side) => (
                <button
                  key={side}
                  className={printSide === side ? "active" : ""}
                  onClick={() => {
                    setPrintSide(side);
                    setPreviewMode("photo");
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
                  setThumbOverrideSrc(src);
                  const matchedEntry = Object.entries(activeColorMap).find(([, u]) => u === src);
                  if (matchedEntry) {
                    const sw = COLOR_SWATCHES.find((s) => s.name === matchedEntry[0]);
                    if (sw) {
                      setColor(sw.name);
                      setColorHex(sw.hex);
                    }
                  }
                  setPreviewMode("photo");
                }}
              >
                <img src={src} alt={`Góc xem ${i + 1} áo ${product.name}`} />
              </button>
            ))}
          </div>

          <button
            type="button"
            className="tf-artist-support-card"
            style={{ width: "100%", textAlign: "left", cursor: "pointer" }}
            onClick={() =>
              onSelectArtist
                ? onSelectArtist(product.designer)
                : onFilterProducts?.({ search: product.designer })
            }
          >
            <Icon name="star" size={18} />
            <div>
              <b>Thiết kế chính chủ từ tác giả</b>
              <span>
                Mỗi đơn hàng đều chia sẻ nhuận bút trực tiếp cho tác giả <b>{product.designer}</b>. Phôi{" "}
                <b>{garmentSpec.label}</b> ({fabricSpec.label}).
              </span>
            </div>
          </button>
        </div>

        <div className="detail-info tf-buy-box">
          <div className="tf-pdp-top-meta">
            <button
              type="button"
              className="tf-artist-credit tc-link-inline"
              onClick={() =>
                onSelectArtist
                  ? onSelectArtist(product.designer)
                  : onFilterProducts?.({ search: product.designer })
              }
            >
              <Icon name="edit" size={15} /> Tác giả: {product.designer}
            </button>
            <button
              type="button"
              className="tf-top-seller-badge tc-link-inline"
              onClick={() => document.getElementById("product-reviews")?.scrollIntoView({ behavior: "smooth" })}
            >
              ★ {ratingAvg.toFixed(1)} ({reviewCount} đánh giá) | Đã bán {product.soldCount ?? product.sold}
            </button>
          </div>

          <h1>{product.name}</h1>

          <div className="tf-price-row tf-pdp-price">
            <strong className="tf-sale-price">{formatPrice(computedUnitPrice)}</strong>
          </div>

          <div className="tf-option-block">
            <label style={{ display: "block", fontSize: 13.5, fontWeight: 700, marginBottom: 10, color: "#111111" }}>
              Kiểu phôi áo thun
            </label>
            <div className="fit-pill-list">
              {categoryItems.map((item) => {
                const isTeeFuryCatalog =
                  /^https?:\/\//i.test(product.image || "") ||
                  Object.keys(colorMockupMap).length > 0;
                const cachedVariant =
                  product.apiProductId && item.id !== "crew-tee"
                    ? garmentMockupClientCache.get(`${product.apiProductId}:${item.id}:Unisex`)
                    : undefined;
                const blankUnavailable =
                  isTeeFuryCatalog &&
                  item.id !== "crew-tee" &&
                  cachedVariant !== undefined &&
                  !cachedVariant.defaultImage &&
                  cachedVariant.images.length === 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={blankUnavailable}
                    className={garment === item.id ? "active" : ""}
                    style={
                      blankUnavailable
                        ? { opacity: 0.45, cursor: "not-allowed", filter: "grayscale(0.6)" }
                        : undefined
                    }
                    onClick={() => !blankUnavailable && handleSelectGarment(item.id)}
                  >
                    <GarmentMiniIcon garment={item.id} />
                    <span>
                      <b>{item.label}</b>
                      <small>{blankUnavailable ? "Chưa có phôi này" : item.shortNote}</small>
                    </span>
                  </button>
                );
              })}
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
              <label>Chất liệu vải</label>
              <select
                className="tf-teal-select"
                value={fabricId}
                onChange={(e) => {
                  setFabricId(e.target.value as FabricLineId);
                }}
              >
                {ALL_FABRIC_OPTIONS.map((fb) => (
                  <option key={fb.id} value={fb.id}>
                    {fb.label}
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
              {availableSwatches.map((c) => (
                <button
                  aria-label={c.name}
                  className={color === c.name ? "active" : ""}
                  onClick={() => {
                    setColor(c.name);
                    setColorHex(c.hex);
                    setThumbOverrideSrc(null);
                    const matchedUrl = activeColorMap[c.name];
                    if (matchedUrl) {
                      const idx = gallery.indexOf(matchedUrl);
                      if (idx >= 0) setActiveThumb(idx);
                      setPreviewMode("photo");
                    } else {
                      setPreviewMode(realColorUrls.length === 0 ? "2d" : "photo");
                    }
                  }}
                  key={c.name}
                  style={{ background: c.hex }}
                  title={c.name}
                />
              ))}
            </div>
          </div>

          <div className="selector">
            <label>
              <span>
                Chọn size: <b>{size}</b>
              </span>
              <button
                style={{ color: "var(--brand-primary-ink)", fontWeight: 700 }}
                onClick={() => setSizeModalOpen(true)}
              >
                Bảng chọn size
              </button>
            </label>
            <div className="tf-size-pills">
              {["S", "M", "L", "XL", "2XL", "3XL"].map((s) => (
                <button className={size === s ? "active" : ""} onClick={() => setSize(s)} key={s}>
                  {s}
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
              type="button"
              className="add-main"
              onClick={async (e) => {
                const triggerEl = e.currentTarget;
                setAddError("");
                const result = await onAdd(
                  {
                    productId: product.id,
                    apiProductId: product.apiProductId,
                    productName: product.name,
                    productImage: mainDisplaySrc || product.image,
                    color,
                    colorHex,
                    size,
                    printSide,
                    blankStyle: `${garmentSpec.label} (${gender}) - ${fabricSpec.label}`,
                    garmentKey: garment,
                    fabricKey: fabricId,
                    genderFit: gender,
                    unitPrice: computedUnitPrice,
                    quantity,
                  },
                  triggerEl,
                );
                if (result && !result.ok) {
                  setAddError(result.error || "Không thể thêm vào giỏ hàng.");
                  return;
                }
                window.location.href = "/checkout";
              }}
            >
              Mua ngay
            </button>
            <button
              type="button"
              className="outline"
              style={{
                height: 48,
                padding: "0 18px",
                margin: 0,
                whiteSpace: "nowrap",
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
              }}
              onClick={async (e) => {
                const triggerEl = e.currentTarget;
                setAddError("");
                const result = await onAdd(
                  {
                    productId: product.id,
                    apiProductId: product.apiProductId,
                    productName: product.name,
                    productImage: mainDisplaySrc || product.image,
                    color,
                    colorHex,
                    size,
                    printSide,
                    blankStyle: `${garmentSpec.label} (${gender}) - ${fabricSpec.label}`,
                    garmentKey: garment,
                    fabricKey: fabricId,
                    genderFit: gender,
                    unitPrice: computedUnitPrice,
                    quantity,
                  },
                  triggerEl,
                );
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
                  <Icon name="check" /> Đã thêm
                </>
              ) : (
                <>
                  <Icon name="bag" /> Thêm vào giỏ hàng
                </>
              )}
            </button>
          </div>

          <div className="tc-pdp-policy-box">
            <Icon name="alert" size={16} />
            <div>
              <b>Đổi trả & Đổi size linh hoạt trong 7 ngày</b>
              <p>
                Miễn phí in lại hoặc hoàn tiền 100% nếu lỗi in ấn, sai mẫu hoặc hư hỏng vận chuyển.
                Hỗ trợ đổi size 1 lần trong 7 ngày đối với mẫu danh mục có sẵn (áo chưa giặt, còn
                nguyên tem mác; khách hàng thanh toán phí vận chuyển 2 chiều).
              </p>
            </div>
          </div>

          <div className="tf-pdp-tabs">
            <div className="tf-pdp-tab-head">
              <button
                className={activeTab === "desc" ? "active" : ""}
                onClick={() => setActiveTab("desc")}
              >
                Mô tả &amp; Chất liệu
              </button>
              <button
                className={activeTab === "sizeguide" ? "active" : ""}
                onClick={() => setActiveTab("sizeguide")}
              >
                Hướng dẫn chọn size
              </button>
              <button
                className={activeTab === "policy" ? "active" : ""}
                onClick={() => setActiveTab("policy")}
              >
                Chính sách đổi trả
              </button>
            </div>

            {activeTab === "desc" && (
              <div className="tf-pdp-tab-body">
                <p>
                  <b>{product.name}</b> được in trên phôi <b>{garmentSpec.label}</b> (phom{" "}
                  <b>{gender}</b>, {fabricSpec.label}).{" "}
                  {product.description &&
                  !/is a great|from our amazing|this product was designed by|mens basic tee/i.test(
                    product.description,
                  )
                    ? product.description
                    : fabricSpec.description}{" "}
                  Tác phẩm bản quyền bởi <b>{product.designer}</b>.
                </p>
                <ul style={{ marginTop: 10 }}>
                  {garmentSpec.materialSpecs.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                  <li>Chất vải đang chọn: {fabricSpec.label} — {fabricSpec.description}</li>
                </ul>
              </div>
            )}

            {activeTab === "sizeguide" && (
              <div className="tf-pdp-tab-body">
                <p style={{ marginBottom: 10 }}>
                  Bảng thông số phôi <b>{garmentSpec.label}</b> ({gender}) tham khảo theo chiều cao &amp; cân nặng:
                </p>
                <table className="tc-size-table-inline">
                  <thead>
                    <tr>
                      <th>Size</th>
                      <th>Ngang áo</th>
                      <th>Dài áo</th>
                      <th>Chiều cao</th>
                      <th>Cân nặng</th>
                    </tr>
                  </thead>
                  <tbody>
                    {SIZE_GUIDE_ROWS.map((row) => (
                      <tr key={row[0]}>
                        <td><b>{row[0]}</b></td>
                        <td>{row[1]}</td>
                        <td>{row[2]}</td>
                        <td>{row[3]}</td>
                        <td>{row[4]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <small style={{ display: "block", marginTop: 8, color: "var(--color-text-secondary)" }}>
                  Sai số đo thủ công cho phép ±2 cm. Chọn tăng 1 size nếu bạn thích mặc rộng thoải mái.
                </small>
              </div>
            )}

            {activeTab === "policy" && (
              <div className="tf-pdp-tab-body">
                <ul>
                  <li>Thời hạn hỗ trợ: trong vòng 7 ngày kể từ lúc giao thành công.</li>
                  <li>
                    Miễn phí in lại hoặc hoàn tiền 100%: lỗi in ấn, lem mực, rách vải, giao sai mẫu/màu.
                  </li>
                  <li>
                    Đổi size linh hoạt (1 lần trong 7 ngày): áp dụng cho mẫu danh mục có sẵn chưa
                    giặt, còn nguyên tem mác (khách hàng thanh toán phí vận chuyển 2 chiều).
                  </li>
                  <li>Không hỗ trợ hoàn tiền đối với trường hợp đổi ý không muốn nhận hàng.</li>
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>

      <section id="product-reviews" className="tc-shopee-reviews">
        <h2>Đánh giá sản phẩm</h2>

        <div className="tc-shopee-overview">
          <div className="tc-shopee-score">
            <div>
              <strong>{ratingAvg.toFixed(1)}</strong>
              <span>trên 5</span>
            </div>
            <div className="tc-shopee-stars" aria-label={`Đánh giá ${ratingAvg.toFixed(1)} trên 5 sao`}>
              {"★★★★★"}
            </div>
            <small style={{ color: "var(--color-text-secondary)" }}>
              {reviewCount} lượt đánh giá
            </small>
          </div>

          <div className="tc-shopee-filters" role="group" aria-label="Lọc đánh giá theo số sao">
            {(
              [
                { id: "all", label: `Tất cả (${reviews.length})` },
                { id: "5", label: `5 Sao (${reviews.filter((r) => r.rating === 5).length})` },
                { id: "4", label: `4 Sao (${reviews.filter((r) => r.rating === 4).length})` },
                { id: "3", label: `3 Sao (${reviews.filter((r) => r.rating === 3).length})` },
                { id: "2", label: `2 Sao (${reviews.filter((r) => r.rating === 2).length})` },
                { id: "1", label: `1 Sao (${reviews.filter((r) => r.rating === 1).length})` },
                { id: "comment", label: `Có bình luận (${reviews.filter((r) => r.comment.trim().length > 0).length})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                className={`tc-shopee-filter-btn ${reviewFilter === f.id ? "active" : ""}`}
                onClick={() => setReviewFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {reviewsLoading ? (
          <p style={{ color: "var(--color-text-secondary)" }}>Đang tải đánh giá sản phẩm...</p>
        ) : displayedReviews.length === 0 ? (
          <p style={{ color: "var(--color-text-secondary)", padding: "12px 0" }}>
            {reviews.length === 0
              ? "Chưa có đánh giá nào cho sản phẩm này. Hãy là người đầu tiên chia sẻ trải nghiệm!"
              : "Không có đánh giá nào khớp bộ lọc sao đang chọn."}
          </p>
        ) : (
          <div className="tc-shopee-review-list">
            {displayedReviews.map((rev) => (
              <article key={rev.review_id} className="tc-shopee-review-item">
                <div className="tc-shopee-avatar" aria-hidden="true">
                  {rev.author_name.trim().slice(0, 1).toUpperCase()}
                </div>
                <div className="tc-shopee-review-body">
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <b>{rev.author_name}</b>
                    {rev.verified_purchase && (
                      <span
                        style={{
                          background: "#dcfce7",
                          color: "#15803d",
                          padding: "2px 8px",
                          borderRadius: 999,
                          fontSize: 11,
                          fontWeight: 600,
                        }}
                      >
                        Đã mua hàng
                      </span>
                    )}
                  </div>
                  <div style={{ color: "#ee4d2d", fontSize: 13, marginTop: 2 }}>
                    {"★".repeat(rev.rating)}
                    {"☆".repeat(Math.max(0, 5 - rev.rating))}
                  </div>
                  <div className="tc-shopee-review-meta">
                    {(() => {
                      const seed = rev.review_id
                        .split("")
                        .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
                      const revColors = ["Đen Classic", "Xanh Navy", "Trắng Tinh", "Xám Heather"];
                      const revSizes = ["M", "L", "XL"];
                      return `${new Date(rev.created_at).toLocaleDateString("vi-VN")} | Phân loại hàng: Áo thun Cổ tròn, ${revColors[seed % revColors.length]}, Size ${revSizes[seed % revSizes.length]}`;
                    })()}
                  </div>
                  <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55 }}>{rev.comment}</p>
                </div>
              </article>
            ))}
          </div>
        )}

        <div className="tc-shopee-write-box">
          <b>Viết đánh giá của bạn</b>
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => setNewRating(star)}
                style={{
                  padding: "4px 10px",
                  borderRadius: 6,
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
                ? "Chia sẻ cảm nhận về chất vải, hình in và form áo thực tế..."
                : "Đăng nhập để gửi đánh giá cho thiết kế này..."
            }
            style={{ padding: 10, borderRadius: 8, border: "1px solid var(--color-border)", background: "#ffffff" }}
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
      </section>

      <section className="related-products">
        <div className="section-heading">
          <div>
            <p>Gợi ý dành riêng cho bạn</p>
            <h2>Có thể bạn cũng thích</h2>
          </div>
          {totalRelatedSlides > 1 && (
            <div className="tf-carousel-controls">
              <button
                type="button"
                className="tf-carousel-arrow"
                aria-label="Xem 4 mẫu trước"
                onClick={() =>
                  setRelatedSlide((s) => (s - 1 + totalRelatedSlides) % totalRelatedSlides)
                }
              >
                ←
              </button>
              <span>
                {safeRelatedSlide + 1} / {totalRelatedSlides}
              </span>
              <button
                type="button"
                className="tf-carousel-arrow"
                aria-label="Xem 4 mẫu tiếp theo"
                onClick={() => setRelatedSlide((s) => (s + 1) % totalRelatedSlides)}
              >
                →
              </button>
            </div>
          )}
        </div>
        <div className="tf-related-carousel-wrap">
          {totalRelatedSlides > 1 && (
            <button
              type="button"
              className="tf-carousel-edge-btn prev"
              aria-label="Mẫu trước"
              onClick={() =>
                setRelatedSlide((s) => (s - 1 + totalRelatedSlides) % totalRelatedSlides)
              }
            >
              ‹
            </button>
          )}
          <div className="product-grid featured">
            {visibleRelated.map((item) => {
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
                  onSelectArtist={onSelectArtist}
                  onAdd={(originEl) =>
                    onAdd(
                      {
                        productId: item.id,
                        color: COLOR_SWATCHES[0].name,
                        colorHex: COLOR_SWATCHES[0].hex,
                        size: "L",
                        printSide: "Mặt trước",
                        blankStyle: `${GARMENT_CATALOG[0].label} (Unisex) - Cotton Compact 250gsm`,
                        garmentKey: "crew-tee",
                        fabricKey: "compact-250",
                        genderFit: "Unisex",
                        unitPrice: item.price,
                        quantity: 1,
                      },
                      originEl,
                    )
                  }
                />
              );
            })}
          </div>
          {totalRelatedSlides > 1 && (
            <button
              type="button"
              className="tf-carousel-edge-btn next"
              aria-label="Mẫu tiếp theo"
              onClick={() => setRelatedSlide((s) => (s + 1) % totalRelatedSlides)}
            >
              ›
            </button>
          )}
        </div>
      </section>

      <Modal open={sizeModalOpen} onClose={() => setSizeModalOpen(false)}>
        <p className="page-kicker">Hướng dẫn chọn kích thước</p>
        <h2>Bảng size {garmentSpec.label} ({gender})</h2>
        <div style={{ marginTop: 12, overflowX: "auto" }}>
          <table className="tc-size-table-inline">
            <thead>
              <tr>
                <th>Size</th>
                <th>Ngang áo</th>
                <th>Dài áo</th>
                <th>Chiều cao</th>
                <th>Cân nặng</th>
              </tr>
            </thead>
            <tbody>
              {SIZE_GUIDE_ROWS.map((row) => (
                <tr key={row[0]}>
                  <td><b>{row[0]}</b></td>
                  <td>{row[1]}</td>
                  <td>{row[2]}</td>
                  <td>{row[3]}</td>
                  <td>{row[4]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <small style={{ display: "block", marginTop: 10, color: "var(--color-text-secondary)" }}>
            Sai số đo thủ công cho phép ±2 cm. Chọn tăng 1 size nếu thích mặc rộng.
          </small>
        </div>
        <div className="review-dialog-actions" style={{ marginTop: "16px" }}>
          <button className="primary dark" onClick={() => setSizeModalOpen(false)}>
            Đã hiểu
          </button>
        </div>
      </Modal>
    </main>
  );
}
