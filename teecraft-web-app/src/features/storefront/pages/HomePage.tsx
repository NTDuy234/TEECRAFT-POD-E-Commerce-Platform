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
      {/* Clean Bright TeeFury-Styled Hero */}
      <section className="tf-home-hero" style={{ marginTop: 24 }}>
        <div className="tf-home-hero-copy">
          <p className="page-kicker">Thiết kế độc bản từ họa sĩ Việt</p>
          <h1>
            Áo thun nghệ sĩ độc bản.
            <br />
            In sắc nét theo từng đơn hàng.
          </h1>
          <p className="tf-home-hero-desc">
            Chọn thiết kế sáng tạo, ướm thử màu phôi áo trực tiếp và nhận sản phẩm in sắc nét, bền màu.
          </p>
          <div className="tf-home-hero-actions">
            <button className="primary" onClick={onProducts}>
              Khám phá bộ sưu tập <Icon name="arrow" size={16} />
            </button>
            <button className="outline" onClick={() => onSelect(products[0].id)}>
              Xem mẫu nổi bật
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
      </section>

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
