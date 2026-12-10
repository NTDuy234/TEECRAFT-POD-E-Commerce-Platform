import { products } from "../../../data/products.mock";
import { ProductCard } from "../../../components/commerce/ProductCard";
import { Icon } from "../../../components/ui/Icon";

export function Home({
  onProducts,
  onSelect,
  onAdd,
}: {
  onProducts: () => void;
  onSelect: (id: number) => void;
  onAdd: (id: number) => void;
}) {
  const heroPair = [products[0], products[4]];

  return (
    <main>
      {/* Full-Bleed TeeFury Graphic Hero Banner (matching g1_teefury_home.png) */}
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
              <button className="tf-hero-code-btn" onClick={onProducts}>
                MÃ GIẢM 15%: <b>TEECRAFT</b>
              </button>
              <button className="tf-hero-shop-btn" onClick={onProducts}>
                MUA NGAY <Icon name="arrow" size={16} />
              </button>
            </div>
          </div>

          <div className="tf-hero-visual">
            {heroPair.map((item) => (
              <button key={item.id} className="tf-hero-card" onClick={() => onSelect(item.id)}>
                <img src={item.image} alt={item.name} />
                <span className="tf-hero-card-meta">bởi {item.designer}</span>
                <strong>{item.name}</strong>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Full-width Black Countdown Strip (matching TeeFury Battle/Deal bar) */}
      <div className="tf-countdown-bar">
        <span className="tf-countdown-label">ƯU ĐÃI TRONG NGÀY KẾT THÚC SAU:</span>
        <div className="tf-countdown-tiles">
          <div className="tf-cd-tile">
            <b>15</b>
            <small>GIỜ</small>
          </div>
          <div className="tf-cd-tile">
            <b>40</b>
            <small>PHÚT</small>
          </div>
          <div className="tf-cd-tile">
            <b>06</b>
            <small>GIÂY</small>
          </div>
        </div>
        <button className="tf-cd-link" onClick={onProducts}>
          XEM TẤT CẢ MẪU HÔM NAY →
        </button>
      </div>

      <section className="category-strip">
        {["Mới ra mắt", "Nghệ thuật Việt", "Đồ họa tối giản", "Văn hóa Gen Z"].map((c, i) => (
          <button key={c} onClick={onProducts}>
            <b>0{i + 1}</b>
            <span>{c}</span>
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
          {products.slice(0, 8).map((p) => (
            <ProductCard
              key={p.id}
              product={p}
              onSelect={() => onSelect(p.id)}
              onAdd={() => onAdd(p.id)}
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
