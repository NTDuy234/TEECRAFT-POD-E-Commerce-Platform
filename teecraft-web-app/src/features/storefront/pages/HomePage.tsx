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
  onSelect,
  onAdd,
  wishlistIds = [],
  onToggleWishlist,
  onUsePromo,
}: {
  catalogProducts?: Product[];
  onProducts: () => void;
  onFilterProducts?: (preset: { category?: string; sort?: string }) => void;
  onSelect: (id: number, prodObj?: Product) => void;
  onAdd: (id: number, prodObj?: Product) => void;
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

  const heroPair = [
    catalogProducts[0] || baseProducts[0],
    catalogProducts[4] || catalogProducts[1] || baseProducts[4],
  ];

  const isLiked = (p: Product) =>
    wishlistIds.includes(p.apiProductId || "") || wishlistIds.includes(String(p.id));

  return (
    <main>
      <section className="tf-home-hero-full">
        <div className="tf-hero-burst-inner">
          <div className="tf-hero-copy-center">
            <span className="tf-hero-promo-badge">BỘ SƯU TẬP MỚI · IN THEO ĐƠN</span>
            <h1>
              ÁO THUN ĐỒ HỌA ĐỘC BẢN
              <br />
              ƯU ĐÃI ĐẶC BIỆT TRONG NGÀY
            </h1>
            <p>
              Hơn 500 thiết kế từ cộng đồng họa sĩ độc lập Việt Nam · In DTG sắc nét trên phôi
              Cotton 250gsm.
            </p>
            <div className="tf-hero-cta-row">
              <button
                className="tf-hero-code-btn"
                onClick={() => {
                  onUsePromo?.("TEECRAFT15");
                  onProducts();
                }}
              >
                MÃ GIẢM 15%: <b>TEECRAFT15</b>
              </button>
              <button className="tf-hero-shop-btn" onClick={onProducts}>
                MUA NGAY <Icon name="arrow" size={16} />
              </button>
            </div>
          </div>

          <div className="tf-hero-visual">
            {heroPair.map((item) => (
              <button key={item.id} className="tf-hero-card" onClick={() => onSelect(item.id, item)}>
                <img src={item.image} alt={item.name} />
                <span className="tf-hero-card-meta">bởi {item.designer}</span>
                <strong>{item.name}</strong>
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="tf-countdown-bar">
        <span className="tf-countdown-label">ƯU ĐÃI TRONG NGÀY KẾT THÚC SAU:</span>
        <div className="tf-countdown-tiles">
          <div className="tf-cd-tile">
            <b>{countdown.hh}</b>
            <small>GIỜ</small>
          </div>
          <div className="tf-cd-tile">
            <b>{countdown.mm}</b>
            <small>PHÚT</small>
          </div>
          <div className="tf-cd-tile">
            <b>{countdown.ss}</b>
            <small>GIÂY</small>
          </div>
        </div>
        <button className="tf-cd-link" onClick={onProducts}>
          XEM TẤT CẢ MẪU HÔM NAY →
        </button>
      </div>

      <section className="category-strip">
        {[
          { label: "Mới ra mắt", preset: { sort: "new" } },
          { label: "Nghệ thuật Việt", preset: { category: "Nghệ thuật Việt" } },
          { label: "Đồ họa tối giản", preset: { category: "Đồ họa tối giản" } },
          { label: "Văn hóa Gen Z", preset: { category: "Văn hóa Gen Z" } },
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
            <p>Được yêu thích nhất</p>
            <h2>Bộ sưu tập nổi bật</h2>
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
              onAdd={() => onAdd(p.id, p)}
            />
          ))}
        </div>
      </section>

      <section className="tc-trust-strip">
        <div>
          <b>In DTG sắc nét, bền màu</b>
          <span>Phôi áo Cotton 220–250gsm bền màu, kiểm soát chất lượng tại xưởng.</span>
        </div>
        <div>
          <b>100% kiểm duyệt bản quyền</b>
          <span>Ủng hộ họa sĩ độc lập với minh bạch tác giả trên từng sản phẩm.</span>
        </div>
        <div>
          <b>Bảo hành đổi trả 7 ngày</b>
          <span>Miễn phí in lại hoặc hoàn tiền nhanh khi có lỗi in ấn hay vận chuyển.</span>
        </div>
      </section>
    </main>
  );
}
