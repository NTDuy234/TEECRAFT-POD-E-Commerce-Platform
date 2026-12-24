import { useEffect, useMemo, useState } from "react";
import { products as baseProducts, type Product } from "../../../data/products.mock";
import { ProductCard } from "../../../components/commerce/ProductCard";
import { Icon } from "../../../components/ui/Icon";

const HOME_CATEGORIES = [
  { name: "Anime & Manga", subtitle: "Nhân vật & manga", tag: "01" },
  { name: "Gaming & Pop Culture", subtitle: "Game & văn hóa số", tag: "02" },
  { name: "Phim ảnh & Văn hóa đại chúng", subtitle: "Điện ảnh kinh điển", tag: "03" },
  { name: "Nghệ thuật & Minh họa", subtitle: "Minh họa độc bản", tag: "04" },
  { name: "Hoài cổ & Retro", subtitle: "Phong cách thập niên", tag: "05" },
  { name: "Thiên nhiên & Động vật", subtitle: "Thiên nhiên & thú cưng", tag: "06" },
];

const HOME_TRENDING_TABS = [
  "Tất cả",
  "Anime & Manga",
  "Gaming & Pop Culture",
  "Phim ảnh & Văn hóa đại chúng",
  "Nghệ thuật & Minh họa",
];

function computeRemainingToday() {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(23, 59, 59, 999);
  const diffSec = Math.max(0, Math.floor((midnight.getTime() - now.getTime()) / 1000));
  const hours = Math.floor(diffSec / 3600);
  const minutes = Math.floor((diffSec % 3600) / 60);
  const seconds = diffSec % 60;
  return {
    hh: String(hours).padStart(2, "0"),
    mm: String(minutes).padStart(2, "0"),
    ss: String(seconds).padStart(2, "0"),
  };
}

export function Home({
  catalogProducts = baseProducts,
  onProducts,
  onFilterProducts,
  onSelectArtist,
  onReturns,
  onSelect,
  onAdd,
  wishlistIds = [],
  onToggleWishlist,
  onUsePromo,
}: {
  catalogProducts?: Product[];
  onProducts: () => void;
  onFilterProducts?: (preset: {
    category?: string;
    sort?: string;
    search?: string;
    price?: string;
    minRating?: string;
    colorTone?: string;
    bestseller?: boolean;
  }) => void;
  onSelectArtist?: (artistName: string) => void;
  onReturns?: () => void;
  onSelect: (id: number, prodObj?: Product) => void;
  onAdd: (id: number, prodObj?: Product, originEl?: HTMLElement | null) => void;
  wishlistIds?: string[];
  onToggleWishlist?: (uiProductId: number, apiProductId?: string) => void;
  onUsePromo?: (code: string) => void;
}) {
  const [countdown, setCountdown] = useState(computeRemainingToday);
  const [activeTab, setActiveTab] = useState("Tất cả");

  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdown(computeRemainingToday());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const crawledCatalog = useMemo(() => {
    const crawled = catalogProducts.filter((p) => !p.image?.includes("/api/media/"));
    return crawled.length > 0 ? crawled : catalogProducts;
  }, [catalogProducts]);

  const heroPair = crawledCatalog.length > 0
    ? [crawledCatalog[0], crawledCatalog[4] || crawledCatalog[1] || crawledCatalog[0]].filter(Boolean)
    : [];

  const categoryCards = useMemo(() => {
    return HOME_CATEGORIES.map((cat, idx) => {
      const matched = crawledCatalog.filter((p) => p.category === cat.name);
      const thumb = matched[0]?.image || crawledCatalog[idx % Math.max(1, crawledCatalog.length)]?.image || "";
      return { ...cat, thumb };
    });
  }, [crawledCatalog]);

  const trendingProducts = useMemo(() => {
    const pool =
      activeTab === "Tất cả"
        ? crawledCatalog
        : crawledCatalog.filter((p) => p.category === activeTab);
    return (pool.length > 0 ? pool : crawledCatalog).slice(0, 8);
  }, [activeTab, crawledCatalog]);

  const featuredArtists = useMemo(() => {
    const map = new Map<string, { name: string; image: string; count: number; sampleTitle: string }>();
    for (const p of catalogProducts) {
      const key = p.designer?.trim();
      if (!key) continue;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(key, {
          name: key,
          image: p.image,
          count: 1,
          sampleTitle: p.name,
        });
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 4);
  }, [catalogProducts]);

  const newArrivals = useMemo(() => {
    if (catalogProducts.length >= 12) {
      return catalogProducts.slice(8, 12);
    }
    return catalogProducts.slice(0, 4);
  }, [catalogProducts]);

  const isLiked = (p: Product) =>
    wishlistIds.includes(p.apiProductId || "") || wishlistIds.includes(String(p.id));

  return (
    <main>
      <section className="tf-home-hero-full">
        <div className="tf-hero-burst-inner">
          <div className="tf-hero-copy-center">
            <button
              type="button"
              className="tf-hero-promo-badge"
              onClick={() => (onFilterProducts ? onFilterProducts({ sort: "new" }) : onProducts())}
            >
              Bộ sưu tập mới - In mới từng đơn
            </button>
            <h1>
              Áo thun in hình thiết kế riêng
              <br />
              Săn ưu đãi mới mỗi ngày
            </h1>
            <p>
              Hơn 500 mẫu áo chọn lọc từ cộng đồng sáng tạo, in sắc nét trên nền vải Cotton 100%
              thoáng mát.
            </p>
            <div className="tf-hero-cta-row">
              <button
                className="tf-hero-code-btn"
                onClick={() => {
                  onUsePromo?.("TEECRAFT15");
                  onProducts();
                }}
              >
                Mã giảm 15%: <b>TEECRAFT15</b>
              </button>
              <button className="tf-hero-shop-btn" onClick={onProducts}>
                Mua ngay <Icon name="arrow" size={16} />
              </button>
            </div>
          </div>

          <div className="tf-hero-visual">
            {heroPair.map((item) => (
              <button key={item.id} className="tf-hero-card" onClick={() => onSelect(item.id, item)}>
                <img src={item.image} alt={item.name} />
                <span className="tf-hero-card-meta">Tác giả: {item.designer}</span>
                <strong>{item.name}</strong>
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="tf-countdown-bar">
        <span className="tf-countdown-label">Ưu đãi hôm nay còn lại:</span>
        <div className="tf-countdown-tiles">
          <div className="tf-cd-tile">
            <b>{countdown.hh}</b>
            <small>Giờ</small>
          </div>
          <div className="tf-cd-tile">
            <b>{countdown.mm}</b>
            <small>Phút</small>
          </div>
          <div className="tf-cd-tile">
            <b>{countdown.ss}</b>
            <small>Giây</small>
          </div>
        </div>
        <button className="tf-cd-link" onClick={onProducts}>
          Xem toàn bộ bộ sưu tập →
        </button>
      </div>

      <section className="content-section tf-home-section">
        <div className="section-heading">
          <div>
            <p>Khám phá theo chủ đề</p>
            <h2>6 danh mục thiết kế nổi bật</h2>
          </div>
          <button className="text-link" onClick={onProducts}>
            Tất cả sản phẩm <Icon name="arrow" size={18} />
          </button>
        </div>
        <div className="tf-cat-banner-grid">
          {categoryCards.map((cat) => (
            <button
              key={cat.name}
              type="button"
              className="tf-cat-banner-tile"
              onClick={() => (onFilterProducts ? onFilterProducts({ category: cat.name }) : onProducts())}
            >
              {cat.thumb && (
                <div className="tf-cat-art-bg" aria-hidden="true">
                  <img src={cat.thumb} alt="" loading="lazy" />
                </div>
              )}
              <div className="tf-cat-banner-inner">
                <span className="tf-cat-banner-num">{cat.tag}</span>
                <strong>{cat.name}</strong>
                <small>{cat.subtitle}</small>
                <span className="tf-cat-banner-cta">Khám phá →</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      <section className="content-section tf-home-section">
        <div className="section-heading">
          <div>
            <p>Bán chạy nhất tuần</p>
            <h2>Những mẫu áo được săn đón</h2>
          </div>
          <button
            className="text-link"
            onClick={() =>
              onFilterProducts
                ? onFilterProducts(activeTab === "Tất cả" ? { bestseller: true } : { category: activeTab })
                : onProducts()
            }
          >
            Xem tất cả thiết kế <Icon name="arrow" size={18} />
          </button>
        </div>

        <div className="tf-home-tabs" role="tablist" aria-label="Lọc nhanh theo chủ đề">
          {HOME_TRENDING_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              className={`tf-home-tab ${activeTab === tab ? "active" : ""}`}
              onClick={() => setActiveTab(tab)}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="product-grid featured">
          {trendingProducts.map((p) => (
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
      </section>

      <section className="content-section tf-home-section">
        <div className="tf-editorial-banner-full">
          <img
            src="/banners/banner-pop-culture.jpg"
            alt="Bộ sưu tập áo thun in hình độc bản TeeCraft"
            className="tf-editorial-bg-img"
          />
          <div className="tf-editorial-scrim" />
          <div className="tf-editorial-content">
            <span className="tf-editorial-eyebrow">BỘ SƯU TẬP CHỌN LỌC</span>
            <h2>Hơn 500 hình in độc bản — Không đụng hàng</h2>
            <p>
              Tuyển chọn những thiết kế được đánh giá cao nhất từ cộng đồng sáng tạo, in mới ngay khi bạn đặt đơn.
            </p>
            <div className="tf-editorial-actions">
              <button
                type="button"
                className="tf-editorial-btn-primary"
                onClick={() =>
                  onFilterProducts
                    ? onFilterProducts({ minRating: "4.9", sort: "rating" })
                    : onProducts()
                }
              >
                Khám phá mẫu từ 4.9 ★ →
              </button>
              <button
                type="button"
                className="tf-editorial-btn-outline"
                onClick={() =>
                  onFilterProducts ? onFilterProducts({ bestseller: true }) : onProducts()
                }
              >
                Xem mẫu bán chạy
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="content-section tf-home-section">
        <div className="tf-editorial-duo-grid">
          <div className="tf-editorial-duo-card tf-duo-artists">
            <div className="tf-editorial-scrim-duo" />
            <div className="tf-editorial-duo-content">
              <span className="tf-editorial-eyebrow">CỘNG ĐỒNG SÁNG TẠO</span>
              <h3>199 Tác giả Độc lập</h3>
              <p>Mỗi đơn hàng chia sẻ trực tiếp nhuận bút bản quyền cho tác giả thiết kế.</p>
              {featuredArtists.length > 0 && (
                <div className="tf-duo-artist-pills">
                  {featuredArtists.map((artist) => (
                    <button
                      key={artist.name}
                      type="button"
                      className="tf-duo-artist-pill"
                      onClick={() =>
                        onSelectArtist
                          ? onSelectArtist(artist.name)
                          : onFilterProducts?.({ search: artist.name })
                      }
                    >
                      {artist.name} →
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="tf-editorial-duo-card">
            <img
              src="/banners/banner-craft-cotton.jpg"
              alt="Phôi áo Cotton Compact 250gsm TeeCraft"
              className="tf-editorial-bg-img"
            />
            <div className="tf-editorial-scrim-duo" />
            <div className="tf-editorial-duo-content">
              <span className="tf-editorial-eyebrow">CHẤT LIỆU &amp; CÔNG NGHỆ IN</span>
              <h3>Cotton Compact 250gsm · In DTG</h3>
              <p>Vải cotton 100% chải kỹ đứng phom, đồng giá mọi kích cỡ S–3XL không phụ thu.</p>
              <button
                type="button"
                className="tf-editorial-btn-primary"
                onClick={() =>
                  onFilterProducts
                    ? onFilterProducts({ price: "Dưới 300.000 ₫", sort: "low" })
                    : onProducts()
                }
              >
                Khám phá mẫu dưới 300.000 ₫ →
              </button>
            </div>
          </div>
        </div>
      </section>

      {newArrivals.length > 0 && (
        <section className="content-section tf-home-section">
          <div className="section-heading">
            <div>
              <p>Cập nhật mới</p>
              <h2>Mẫu thiết kế mới lên kệ</h2>
            </div>
            <button
              className="text-link"
              onClick={() => (onFilterProducts ? onFilterProducts({ sort: "new" }) : onProducts())}
            >
              Xem toàn bộ mẫu mới <Icon name="arrow" size={18} />
            </button>
          </div>
          <div className="product-grid featured">
            {newArrivals.map((p) => (
              <ProductCard
                key={`new-${p.apiProductId || p.id}`}
                product={p}
                liked={isLiked(p)}
                onToggleWishlist={() => onToggleWishlist?.(p.id, p.apiProductId)}
                onSelect={() => onSelect(p.id, p)}
                onSelectArtist={onSelectArtist}
                onAdd={(originEl) => onAdd(p.id, p, originEl)}
              />
            ))}
          </div>
        </section>
      )}

      <section className="tc-trust-strip">
        <button type="button" onClick={() => (onFilterProducts ? onFilterProducts({ bestseller: true }) : onProducts())}>
          <b>Hình in sắc nét, bền màu</b>
          <span>Áo cotton dày dặn, thoáng mát, kiểm tra kỹ từng đường in trước khi giao.</span>
        </button>
        <button type="button" onClick={onProducts}>
          <b>Minh bạch tác giả & bản quyền</b>
          <span>100% mẫu thiết kế được kiểm duyệt bản quyền rõ ràng trước khi mở bán.</span>
        </button>
        <button type="button" onClick={() => (onReturns ? onReturns() : onProducts())}>
          <b>Đổi trả dễ dàng trong 7 ngày</b>
          <span>Miễn phí in lại hoặc hoàn tiền 100% nếu sản phẩm có lỗi in ấn hay giao nhầm.</span>
        </button>
      </section>
    </main>
  );
}
