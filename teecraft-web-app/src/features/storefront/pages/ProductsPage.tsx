import { useEffect, useRef, useState } from "react";
import { COLOR_SWATCHES, products as baseProducts, type Product } from "../../../data/products.mock";
import { GARMENT_CATALOG } from "../../../components/commerce/shirtTypes";
import { ProductCard } from "../../../components/commerce/ProductCard";
import { Icon } from "../../../components/ui/Icon";
import { fetchShopArtistsApi, fetchShopProductsApi } from "../../../services/api.client";
import { mapApiProductToUiProduct } from "../../../services/catalog.adapter";

const CATEGORIES = [
  "Tất cả",
  "Anime & Manga",
  "Gaming & Pop Culture",
  "Phim ảnh & Văn hóa đại chúng",
  "Nghệ thuật & Minh họa",
  "Hoài cổ & Retro",
  "Thiên nhiên & Động vật",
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
  onSelectArtist,
  onAdd,
  wishlistIds = [],
  onToggleWishlist,
}: {
  catalogProducts?: Product[];
  backendOnline?: boolean;
  preset?: {
    category?: string;
    sort?: string;
    search?: string;
    price?: string;
    minRating?: string;
    colorTone?: string;
    bestseller?: boolean;
    focusSearch?: boolean;
  };
  onConsumePreset?: () => void;
  onSelect: (id: number, prodObj?: Product) => void;
  onSelectArtist?: (artistName: string) => void;
  onAdd: (id: number, prodObj?: Product, originEl?: HTMLElement | null) => void;
  wishlistIds?: string[];
  onToggleWishlist?: (uiProductId: number, apiProductId?: string) => void;
}) {
  const initialQs =
    typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const [category, setCategory] = useState(initialQs?.get("category") || "Tất cả");
  const [artist, setArtist] = useState(initialQs?.get("artist") || "Tất cả");
  const [artistOptions, setArtistOptions] = useState<Array<{ name: string; count: number }>>([]);
  const [query, setQuery] = useState(initialQs?.get("q") || "");
  const [debouncedQuery, setDebouncedQuery] = useState(initialQs?.get("q") || "");
  const [color, setColor] = useState("Tất cả");
  const [size, setSize] = useState("Tất cả");
  const [blankType, setBlankType] = useState<string>("Tất cả phôi");
  const [price, setPrice] = useState("Tất cả");
  const [minRating, setMinRating] = useState(initialQs?.get("minRating") || "Tất cả");
  const [colorTone, setColorTone] = useState(initialQs?.get("colorTone") || "Tất cả");
  const [placement, setPlacement] = useState(initialQs?.get("placement") || "Tất cả");
  const [fabric, setFabric] = useState(initialQs?.get("fabric") || "Tất cả");
  const [printTech, setPrintTech] = useState(initialQs?.get("printTech") || "Tất cả");
  const [artistSearch, setArtistSearch] = useState("");
  const [bestseller, setBestseller] = useState(initialQs?.get("bestseller") === "true");
  const [sort, setSort] = useState(initialQs?.get("sort") || "popular");
  const [page, setPage] = useState(() => {
    const p = Number(initialQs?.get("page") || "1");
    return Number.isFinite(p) && p >= 1 ? p : 1;
  });

  useEffect(() => {
    if (typeof window === "undefined" || window.location.pathname !== "/products") return;
    const params = new URLSearchParams();
    if (debouncedQuery.trim()) params.set("q", debouncedQuery.trim());
    if (category !== "Tất cả") params.set("category", category);
    if (artist !== "Tất cả") params.set("artist", artist);
    if (minRating !== "Tất cả") params.set("minRating", minRating);
    if (colorTone !== "Tất cả") params.set("colorTone", colorTone);
    if (placement !== "Tất cả") params.set("placement", placement);
    if (fabric !== "Tất cả") params.set("fabric", fabric);
    if (printTech !== "Tất cả") params.set("printTech", printTech);
    if (bestseller) params.set("bestseller", "true");
    if (sort !== "popular") params.set("sort", sort);
    if (page > 1) params.set("page", String(page));
    const qs = params.toString();
    const nextUrl = qs ? `/products?${qs}` : "/products";
    if (window.location.pathname + window.location.search !== nextUrl) {
      window.history.replaceState(null, "", nextUrl);
    }
  }, [debouncedQuery, category, artist, minRating, colorTone, placement, fabric, printTech, bestseller, sort, page]);

  const [serverItems, setServerItems] = useState<Product[] | null>(null);
  const [serverTotal, setServerTotal] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!preset) return;
    if (
      preset.category ||
      preset.sort ||
      preset.search !== undefined ||
      preset.price ||
      preset.minRating ||
      preset.colorTone ||
      preset.bestseller ||
      preset.focusSearch
    ) {
      if (preset.category) setCategory(preset.category);
      if (preset.sort) setSort(preset.sort);
      if (preset.search !== undefined) {
        setQuery(preset.search);
        setDebouncedQuery(preset.search);
      }
      if (preset.price) setPrice(preset.price);
      if (preset.minRating) setMinRating(preset.minRating);
      if (preset.colorTone) setColorTone(preset.colorTone);
      if (preset.bestseller !== undefined) setBestseller(preset.bestseller);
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
      const map = new Map<string, number>();
      for (const item of catalogProducts) {
        map.set(item.designer, (map.get(item.designer) || 0) + 1);
      }
      setArtistOptions(
        Array.from(map.entries())
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
      );
      return;
    }

    let active = true;
    fetchShopArtistsApi()
      .then((res) => {
        if (active && Array.isArray(res.items)) {
          setArtistOptions(res.items);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [backendOnline, catalogProducts]);

  useEffect(() => {
    if (!backendOnline) {
      setServerItems(null);
      setServerTotal(null);
      return;
    }

    let active = true;
    setIsLoading(true);
    const minPrice =
      price === "300.000 ₫ – 330.000 ₫"
        ? 300000
        : price === "330.000 ₫ – 360.000 ₫"
          ? 330001
          : price === "Trên 360.000 ₫"
            ? 360001
            : undefined;
    const maxPrice =
      price === "Dưới 300.000 ₫"
        ? 299999
        : price === "300.000 ₫ – 330.000 ₫"
          ? 330000
          : price === "330.000 ₫ – 360.000 ₫"
            ? 360000
            : undefined;

    fetchShopProductsApi({
      search: debouncedQuery || undefined,
      category: category !== "Tất cả" ? category : undefined,
      artist: artist !== "Tất cả" ? artist : undefined,
      color: color !== "Tất cả" ? color : undefined,
      size: size !== "Tất cả" ? size : undefined,
      garment: blankType !== "Tất cả phôi" ? blankType : undefined,
      minPrice,
      maxPrice,
      minRating: minRating !== "Tất cả" ? Number(minRating) : undefined,
      colorTone: colorTone !== "Tất cả" ? colorTone : undefined,
      placement: placement !== "Tất cả" ? placement : undefined,
      fabric: fabric !== "Tất cả" ? fabric : undefined,
      printTech: printTech !== "Tất cả" ? printTech : undefined,
      bestseller: bestseller || undefined,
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
  }, [backendOnline, debouncedQuery, category, artist, color, size, blankType, price, minRating, colorTone, placement, fabric, printTech, bestseller, sort, page]);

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
        (artist === "Tất cả" || p.designer.toLowerCase() === artist.toLowerCase()) &&
        (p.name.toLowerCase().includes(query.toLowerCase()) ||
          p.designer.toLowerCase().includes(query.toLowerCase())) &&
        (color === "Tất cả" || availableColors(p.id).includes(color)) &&
        (size === "Tất cả" || availableSizes(p.id).includes(size)) &&
        (blankType === "Tất cả phôi" || (p.garmentKey || "crew-tee") === blankType) &&
        (price === "Tất cả" ||
          (price === "Dưới 300.000 ₫" && p.price < 300000) ||
          (price === "300.000 ₫ – 330.000 ₫" && p.price >= 300000 && p.price <= 330000) ||
          (price === "330.000 ₫ – 360.000 ₫" && p.price > 330000 && p.price <= 360000) ||
          (price === "Trên 360.000 ₫" && p.price > 360000)) &&
        (minRating === "Tất cả" || Number(p.rating) >= Number(minRating)),
    )
    .sort((a, b) => {
      if (sort === "low") return a.price - b.price;
      if (sort === "high") return b.price - a.price;
      if (sort === "new") return b.id - a.id;
      if (sort === "az") return a.name.localeCompare(b.name);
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
    setArtist("Tất cả");
    setColor("Tất cả");
    setSize("Tất cả");
    setBlankType("Tất cả phôi");
    setPrice("Tất cả");
    setMinRating("Tất cả");
    setColorTone("Tất cả");
    setPlacement("Tất cả");
    setFabric("Tất cả");
    setPrintTech("Tất cả");
    setArtistSearch("");
    setBestseller(false);
    setQuery("");
    setSort("popular");
    setPage(1);
  };

  const activeChips: Array<{ key: string; label: string; clear: () => void }> = [];
  if (query.trim()) activeChips.push({ key: "q", label: `Từ khóa: "${query.trim()}"`, clear: () => { setQuery(""); setPage(1); } });
  if (category !== "Tất cả") activeChips.push({ key: "cat", label: category, clear: () => { setCategory("Tất cả"); setPage(1); } });
  if (artist !== "Tất cả") activeChips.push({ key: "art", label: `Tác giả: ${artist}`, clear: () => { setArtist("Tất cả"); setPage(1); } });
  if (color !== "Tất cả") activeChips.push({ key: "col", label: `Màu: ${color}`, clear: () => { setColor("Tất cả"); setPage(1); } });
  if (size !== "Tất cả") activeChips.push({ key: "size", label: `Size ${size}`, clear: () => { setSize("Tất cả"); setPage(1); } });
  if (blankType !== "Tất cả phôi") {
    activeChips.push({
      key: "blank",
      label: GARMENT_CATALOG.find((g) => g.id === blankType)?.label || blankType,
      clear: () => { setBlankType("Tất cả phôi"); setPage(1); },
    });
  }
  if (price !== "Tất cả") activeChips.push({ key: "price", label: price, clear: () => { setPrice("Tất cả"); setPage(1); } });
  if (minRating !== "Tất cả") activeChips.push({ key: "rating", label: `Từ ${minRating} ★`, clear: () => { setMinRating("Tất cả"); setPage(1); } });
  if (colorTone !== "Tất cả") {
    const toneLabel = colorTone === "dark" ? "Tông tối" : colorTone === "light" ? "Tông sáng" : "Nhiều phối màu (3+)";
    activeChips.push({ key: "tone", label: toneLabel, clear: () => { setColorTone("Tất cả"); setPage(1); } });
  }
  if (placement !== "Tất cả") activeChips.push({ key: "place", label: `Vị trí: ${placement === "FRONT" ? "Mặt trước" : placement === "BACK" ? "Mặt sau" : "Cả 2 mặt"}`, clear: () => { setPlacement("Tất cả"); setPage(1); } });
  if (fabric !== "Tất cả") {
    const fabLabel = fabric === "basic-180" ? "Cotton Basic 190gsm" : fabric === "compact-250" ? "Cotton Compact 250gsm" : "Heavyweight 320gsm";
    activeChips.push({ key: "fabric", label: `Vải: ${fabLabel}`, clear: () => { setFabric("Tất cả"); setPage(1); } });
  }
  if (printTech !== "Tất cả") activeChips.push({ key: "tech", label: `Công nghệ: In ${printTech}`, clear: () => { setPrintTech("Tất cả"); setPage(1); } });
  if (bestseller) activeChips.push({ key: "best", label: "Bán chạy nhất", clear: () => { setBestseller(false); setPage(1); } });

  const filteredArtists = artistSearch.trim()
    ? artistOptions.filter((a) => a.name.toLowerCase().includes(artistSearch.trim().toLowerCase()))
    : artistOptions;

  const isLiked = (p: Product) =>
    wishlistIds.includes(p.apiProductId || "") || wishlistIds.includes(String(p.id));

  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const pagerNumbers = buildPageNumbers(safePage, totalPages);

  const PRICE_OPTIONS = [
    "Tất cả",
    "Dưới 300.000 ₫",
    "300.000 ₫ – 330.000 ₫",
    "330.000 ₫ – 360.000 ₫",
    "Trên 360.000 ₫",
  ];

  return (
    <main className="catalog-page tf-catalog-full">
      <section className="tf-catalog-header-slim">
        <div className="tf-catalog-header-slim-inner">
          <div>
            <h1>Tất cả áo thun thiết kế</h1>
            <p>
              Hơn 500 hình in độc bản, chọn màu phôi yêu thích và đặt in mới ngay khi lên đơn.
            </p>
          </div>
          <button
            type="button"
            className={`tf-slim-deal-btn ${price === "Dưới 300.000 ₫" ? "active" : ""}`}
            onClick={() => {
              const nextUnder300 = price !== "Dưới 300.000 ₫";
              setPrice(nextUnder300 ? "Dưới 300.000 ₫" : "Tất cả");
              if (nextUnder300) setSort("low");
              setPage(1);
            }}
          >
            {price === "Dưới 300.000 ₫" ? "Đang lọc dưới 300.000 ₫ ×" : "Giá tốt từ 289.000 ₫"}
          </button>
        </div>
      </section>

      <div className="tf-catalog-container">
        <div className="tf-catalog-layout">
          <aside className={`tf-filter-sidebar ${mobileFiltersOpen ? "open" : ""}`} aria-label="Bộ lọc sản phẩm">
            <div className="tf-sidebar-head">
              <h2>Bộ lọc</h2>
              {activeChips.length > 0 && (
                <button type="button" className="tf-sidebar-reset" onClick={resetFilters}>
                  Xóa tất cả ({activeChips.length})
                </button>
              )}
            </div>

            <details className="tf-filter-accordion" open>
              <summary>Danh mục chủ đề</summary>
              <ul className="tf-filter-link-list">
                {CATEGORIES.map((c) => (
                  <li key={c}>
                    <button
                      type="button"
                      className={`tf-filter-link ${category === c ? "active" : ""}`}
                      onClick={() => {
                        setCategory(c);
                        setPage(1);
                      }}
                    >
                      {c}
                    </button>
                  </li>
                ))}
              </ul>
            </details>

            <details className="tf-filter-accordion" open>
              <summary>Phom dáng áo (Fit)</summary>
              <div className="tf-tone-pills">
                {[
                  { id: "crew-tee", label: "Cổ tròn Unisex" },
                  { id: "oversize-tee", label: "Form rộng Oversize" },
                  { id: "heavy-boxy", label: "Boxy Dày" },
                  { id: "long-sleeve", label: "Tay dài" },
                ].map((fit) => (
                  <button
                    key={fit.id}
                    type="button"
                    className={`tf-tone-pill ${blankType === fit.id ? "active" : ""}`}
                    onClick={() => {
                      setBlankType((prev) => (prev === fit.id ? "Tất cả phôi" : fit.id));
                      setPage(1);
                    }}
                  >
                    {fit.label}
                  </button>
                ))}
              </div>
            </details>

            <details className="tf-filter-accordion" open>
              <summary>Màu phôi &amp; Tông màu</summary>
              <div className="tf-tone-pills">
                {[
                  { id: "dark", label: "Tông tối" },
                  { id: "light", label: "Tông sáng" },
                  { id: "multi", label: "Nhiều màu (3+)" },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`tf-tone-pill ${colorTone === t.id ? "active" : ""}`}
                    onClick={() => {
                      setColorTone((prev) => (prev === t.id ? "Tất cả" : t.id));
                      setPage(1);
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="tf-sidebar-swatches">
                {COLOR_SWATCHES.map((sw) => {
                  const selected = color === sw.name;
                  return (
                    <button
                      key={sw.name}
                      type="button"
                      className={`tf-swatch-btn ${selected ? "active" : ""}`}
                      style={{ backgroundColor: sw.hex }}
                      title={sw.name}
                      aria-label={`Lọc màu ${sw.name}`}
                      aria-pressed={selected}
                      onClick={() => {
                        setColor((prev) => (prev === sw.name ? "Tất cả" : sw.name));
                        setPage(1);
                      }}
                    />
                  );
                })}
              </div>
            </details>

            <details className="tf-filter-accordion" open>
              <summary>Kích cỡ</summary>
              <div className="tf-size-grid">
                {["S", "M", "L", "XL", "2XL", "3XL"].map((item) => {
                  const selected = size === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      className={`tf-size-btn ${selected ? "active" : ""}`}
                      onClick={() => {
                        setSize((prev) => (prev === item ? "Tất cả" : item));
                        setPage(1);
                      }}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>
            </details>

            <details className="tf-filter-accordion" open>
              <summary>Khoảng giá</summary>
              <ul className="tf-filter-link-list">
                {PRICE_OPTIONS.map((opt) => (
                  <li key={opt}>
                    <button
                      type="button"
                      className={`tf-filter-link ${price === opt ? "active" : ""}`}
                      onClick={() => {
                        setPrice(opt);
                        setPage(1);
                      }}
                    >
                      {opt}
                    </button>
                  </li>
                ))}
              </ul>
            </details>

            <details className="tf-filter-accordion" open>
              <summary>Định lượng vải (GSM)</summary>
              <div className="tf-tone-pills">
                {[
                  { id: "basic-180", label: "Cotton Basic 190gsm" },
                  { id: "compact-250", label: "Cotton Compact 250gsm" },
                  { id: "heavy-320", label: "Heavyweight 320gsm" },
                ].map((fab) => (
                  <button
                    key={fab.id}
                    type="button"
                    className={`tf-tone-pill ${fabric === fab.id ? "active" : ""}`}
                    onClick={() => {
                      setFabric((prev) => (prev === fab.id ? "Tất cả" : fab.id));
                      setPage(1);
                    }}
                  >
                    {fab.label}
                  </button>
                ))}
              </div>
            </details>

            <details className="tf-filter-accordion">
              <summary>Vị trí in hình</summary>
              <div className="tf-tone-pills">
                {[
                  { id: "FRONT", label: "Mặt trước" },
                  { id: "BACK", label: "Mặt sau" },
                  { id: "BOTH", label: "Cả 2 mặt" },
                ].map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    className={`tf-tone-pill ${placement === pl.id ? "active" : ""}`}
                    onClick={() => {
                      setPlacement((prev) => (prev === pl.id ? "Tất cả" : pl.id));
                      setPage(1);
                    }}
                  >
                    {pl.label}
                  </button>
                ))}
              </div>
            </details>

            <details className="tf-filter-accordion">
              <summary>Công nghệ in POD</summary>
              <div className="tf-tone-pills">
                {[
                  { id: "DTG", label: "In DTG trực tiếp" },
                  { id: "DTF", label: "In DTF nền tối" },
                ].map((tech) => (
                  <button
                    key={tech.id}
                    type="button"
                    className={`tf-tone-pill ${printTech === tech.id ? "active" : ""}`}
                    onClick={() => {
                      setPrintTech((prev) => (prev === tech.id ? "Tất cả" : tech.id));
                      setPage(1);
                    }}
                  >
                    {tech.label}
                  </button>
                ))}
              </div>
            </details>

            <details className="tf-filter-accordion">
              <summary>Đánh giá &amp; Bán chạy</summary>
              <div className="tf-tone-pills">
                <button
                  type="button"
                  className={`tf-tone-pill ${bestseller ? "active" : ""}`}
                  onClick={() => {
                    setBestseller((v) => !v);
                    setPage(1);
                  }}
                >
                  Bán chạy nhất
                </button>
                <button
                  type="button"
                  className={`tf-tone-pill ${minRating === "4.9" ? "active" : ""}`}
                  onClick={() => {
                    setMinRating((prev) => (prev === "4.9" ? "Tất cả" : "4.9"));
                    setPage(1);
                  }}
                >
                  Từ 4.9 ★
                </button>
                <button
                  type="button"
                  className={`tf-tone-pill ${minRating === "4.5" ? "active" : ""}`}
                  onClick={() => {
                    setMinRating((prev) => (prev === "4.5" ? "Tất cả" : "4.5"));
                    setPage(1);
                  }}
                >
                  Từ 4.5 ★
                </button>
              </div>
            </details>

            <details className="tf-filter-accordion">
              <summary>Tác giả ({artistOptions.length})</summary>
              <input
                type="search"
                value={artistSearch}
                onChange={(e) => setArtistSearch(e.target.value)}
                placeholder="Tìm tên tác giả..."
                aria-label="Tìm tên tác giả"
                className="tf-sidebar-artist-search"
              />
              <select
                value={artist}
                onChange={(e) => {
                  setArtist(e.target.value);
                  setPage(1);
                }}
                aria-label="Tác giả"
                className="tf-sidebar-select"
              >
                <option value="Tất cả">Tất cả tác giả ({artistOptions.length})</option>
                {filteredArtists.map((a) => (
                  <option key={a.name} value={a.name}>
                    {a.name} ({a.count})
                  </option>
                ))}
              </select>
            </details>
          </aside>

          <div className="tf-catalog-main">
            <div className="tf-catalog-toolbar">
              <div className="tf-toolbar-left">
                <button
                  type="button"
                  className="tf-mobile-filter-toggle"
                  onClick={() => setMobileFiltersOpen((v) => !v)}
                  aria-expanded={mobileFiltersOpen}
                >
                  {mobileFiltersOpen ? "Ẩn bộ lọc" : `Bộ lọc${activeChips.length > 0 ? ` (${activeChips.length})` : ""}`}
                </button>

                <div className="search-box tf-toolbar-search">
                  <Icon name="search" size={16} />
                  <input
                    ref={searchInputRef}
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Tìm tên áo, tác giả..."
                  />
                </div>

                <span className="tf-toolbar-count">
                  <b>{totalCount}</b> sản phẩm{isLoading ? " · Đang tải..." : ""}
                </span>
              </div>

              <div className="tf-toolbar-right">
                <select
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Sắp xếp"
                  className="tf-toolbar-sort"
                >
                  <option value="popular">Sắp xếp: Bán chạy</option>
                  <option value="rating">Đánh giá cao nhất</option>
                  <option value="new">Mới nhất</option>
                  <option value="low">Giá thấp đến cao</option>
                  <option value="high">Giá cao đến thấp</option>
                  <option value="az">Tên A → Z</option>
                </select>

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
                    {safePage}/{totalPages}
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
            </div>

            {activeChips.length > 0 && (
              <div className="tf-active-chips-row">
                {activeChips.map((ch) => (
                  <button key={ch.key} type="button" className="tf-active-chip" onClick={ch.clear}>
                    <span>{ch.label}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                ))}
              </div>
            )}

            <div className="product-grid catalog">
              {pageItems.map((p) => (
                <ProductCard
                  key={p.apiProductId || p.id}
                  product={p}
                  liked={isLiked(p)}
                  onToggleWishlist={() => onToggleWishlist?.(p.id, p.apiProductId)}
                  onSelect={() => onSelect(p.id, p)}
                  onSelectArtist={onSelectArtist}
                  onAdd={(originEl) => onAdd(p.id, p, originEl)}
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
              <div
                className="empty-state"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 12,
                  textAlign: "center",
                }}
              >
                <p style={{ margin: 0 }}>Không tìm thấy sản phẩm phù hợp với bộ lọc hiện tại.</p>
                <button className="outline" onClick={resetFilters}>
                  Đặt lại bộ lọc
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
