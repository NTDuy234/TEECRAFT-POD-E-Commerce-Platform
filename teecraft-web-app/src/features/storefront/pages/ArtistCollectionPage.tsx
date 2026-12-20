import { useEffect, useState } from "react";
import { products as baseProducts, type Product } from "../../../data/products.mock";
import { ProductCard } from "../../../components/commerce/ProductCard";
import { fetchShopProductsApi } from "../../../services/api.client";
import { mapApiProductToUiProduct } from "../../../services/catalog.adapter";
import { PaginationBar } from "../../../components/ui/PaginationBar";

const ARTIST_CATEGORIES = [
  "Tất cả",
  "Anime & Manga",
  "Gaming & Pop Culture",
  "Phim ảnh & Văn hóa đại chúng",
  "Nghệ thuật & Minh họa",
  "Hoài cổ & Retro",
  "Thiên nhiên & Động vật",
];

export function ArtistCollection({
  artistName,
  catalogProducts = baseProducts,
  backendOnline = false,
  onSelect,
  onAdd,
  onAllProducts,
  wishlistIds = [],
  onToggleWishlist,
}: {
  artistName: string;
  catalogProducts?: Product[];
  backendOnline?: boolean;
  onSelect: (id: number, prodObj?: Product) => void;
  onAdd: (id: number, prodObj?: Product, originEl?: HTMLElement | null) => void;
  onAllProducts: () => void;
  wishlistIds?: string[];
  onToggleWishlist?: (uiProductId: number, apiProductId?: string) => void;
}) {
  const [category, setCategory] = useState("Tất cả");
  const [sort, setSort] = useState("popular");
  const [page, setPage] = useState(1);
  const [serverItems, setServerItems] = useState<Product[] | null>(null);
  const [serverTotal, setServerTotal] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const pageSize = 12;

  useEffect(() => {
    setCategory("Tất cả");
    setSort("popular");
    setPage(1);
  }, [artistName]);

  useEffect(() => {
    if (!backendOnline || !artistName.trim()) {
      setServerItems(null);
      setServerTotal(null);
      return;
    }

    let active = true;
    setIsLoading(true);
    fetchShopProductsApi({
      artist: artistName.trim(),
      category: category !== "Tất cả" ? category : undefined,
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
  }, [backendOnline, artistName, category, sort, page]);

  const localItems = catalogProducts
    .filter(
      (p) =>
        p.designer.toLowerCase() === artistName.toLowerCase() &&
        (category === "Tất cả" || p.category === category),
    )
    .sort((a, b) => {
      if (sort === "low") return a.price - b.price;
      if (sort === "high") return b.price - a.price;
      if (sort === "az") return a.name.localeCompare(b.name);
      if (sort === "za") return b.name.localeCompare(a.name);
      if (sort === "new") return b.id - a.id;
      return (b.soldCount ?? 0) - (a.soldCount ?? 0);
    });

  const usingServer = backendOnline && serverItems !== null && serverTotal !== null;
  const items = usingServer
    ? serverItems!
    : localItems.slice((page - 1) * pageSize, page * pageSize);
  const totalCount = usingServer ? serverTotal! : localItems.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const avatarImg = items[0]?.image || localItems[0]?.image;

  const isLiked = (p: Product) =>
    wishlistIds.includes(p.apiProductId || "") || wishlistIds.includes(String(p.id));

  return (
    <main className="catalog-page tf-catalog-full">
      <section className="tf-artist-banner">
        <div className="tf-artist-banner-inner">
          <div className="tf-artist-avatar-wrap">
            {avatarImg ? (
              <img src={avatarImg} alt={artistName} />
            ) : (
              <span>{artistName.slice(0, 1).toUpperCase()}</span>
            )}
          </div>
          <div className="tf-artist-banner-copy">
            <p>Bộ sưu tập tác giả TeeCraft</p>
            <h1>{artistName}</h1>
            <span>
              <b>{totalCount}</b> mẫu thiết kế bản quyền đang mở bán
            </span>
          </div>
        </div>
      </section>

      <div className="tf-catalog-container">
        <div className="tf-artist-toolbar">
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            aria-label="Danh mục"
            className="tf-select-filter"
          >
            {ARTIST_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c === "Tất cả" ? "Danh mục: Tất cả" : c}
              </option>
            ))}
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
            <option value="popular">Sắp xếp: Bán chạy nhất</option>
            <option value="az">Tên từ A – Z</option>
            <option value="za">Tên từ Z – A</option>
            <option value="new">Mới nhất</option>
            <option value="low">Giá thấp đến cao</option>
            <option value="high">Giá cao đến thấp</option>
          </select>

          <button type="button" className="tf-unfilter-btn" onClick={onAllProducts}>
            Xem tất cả sản phẩm
          </button>
        </div>

        <div className="results-line tf-results-header">
          <div className="tf-results-left">
            <h2 className="tf-results-count">Thiết kế của {artistName}</h2>
            <span>
              <b>{totalCount}</b> sản phẩm
              {category !== "Tất cả" && ` | ${category}`}
              {isLoading && " | Đang tải..."}
            </span>
          </div>
        </div>

        <div className="product-grid catalog">
          {items.map((p) => (
            <ProductCard
              key={p.apiProductId || p.id}
              product={p}
              liked={isLiked(p)}
              onToggleWishlist={() => onToggleWishlist?.(p.id, p.apiProductId)}
              onSelect={() => onSelect(p.id, p)}
              onAdd={(originEl) => onAdd(p.id, p, originEl)}
            />
          ))}
        </div>

        <PaginationBar
          page={page}
          totalItems={totalCount}
          pageSize={pageSize}
          onPageChange={setPage}
          itemLabel="sản phẩm"
        />

        {totalCount === 0 && !isLoading && (
          <div className="empty-state">
            <p>Không có sản phẩm nào trong bộ sưu tập này.</p>
            <button className="outline" onClick={onAllProducts}>
              Quay lại toàn bộ cửa hàng
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
