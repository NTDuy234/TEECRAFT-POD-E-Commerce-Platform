import { useEffect, useState } from "react";
import { products as baseProducts, type Product } from "../../../data/products.mock";
import { ProductCard } from "../../../components/commerce/ProductCard";
import { Icon } from "../../../components/ui/Icon";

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
  onFilterProducts?: (preset: { category?: string; sort?: string; search?: string; price?: string }) => void;
  onSelectArtist?: (artistName: string) => void;
  onReturns?: () => void;
  onSelect: (id: number, prodObj?: Product) => void;
  onAdd: (id: number, prodObj?: Product, originEl?: HTMLElement | null) => void;
  wishlistIds?: string[];
  onToggleWishlist?: (uiProductId: number, apiProductId?: string) => void;
  onUsePromo?: (code: string) => void;
}) {
  const [countdown, setCountdown] = useState(computeRemainingToday);

  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdown(computeRemainingToday());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const heroPair = catalogProducts.length > 0
    ? [catalogProducts[0], catalogProducts[4] || catalogProducts[1] || catalogProducts[0]].filter(Boolean)
    : [];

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

      <section className="category-strip">
        {[
          { label: "Mới ra mắt", preset: { sort: "new" } },
          { label: "Anime & Manga", preset: { category: "Anime & Manga" } },
          { label: "Gaming & Pop Culture", preset: { category: "Gaming & Pop Culture" } },
          { label: "Nghệ thuật & Minh họa", preset: { category: "Nghệ thuật & Minh họa" } },
        ].map((item, i) => (
          <button
            key={item.label}
            onClick={() => (onFilterProducts ? onFilterProducts(item.preset) : onProducts())}
          >
            <b>0{i + 1}</b>
            <span>{item.label}</span>
            <Icon name="arrow" size={18} />
          </button>
        ))}
      </section>

      <section className="content-section">
        <div className="section-heading">
          <div>
            <p>Bán chạy nhất tuần</p>
            <h2>Những mẫu áo được săn đón</h2>
          </div>
          <button className="text-link" onClick={onProducts}>
            Xem tất cả thiết kế <Icon name="arrow" size={18} />
          </button>
        </div>
        <div className="product-grid featured">
          {catalogProducts.slice(0, 8).map((p) => (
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

      <section className="tc-trust-strip">
        <button type="button" onClick={() => (onFilterProducts ? onFilterProducts({ sort: "popular" }) : onProducts())}>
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
