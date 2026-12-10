import { useState } from "react";
import type { Product } from "../../../data/products.mock";
import { COLOR_SWATCHES, formatPrice, photos, products } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { Modal } from "../../../components/ui/Modal";
import { MockupCanvas } from "../../../components/commerce/MockupCanvas";
import { ProductCard } from "../../../components/commerce/ProductCard";

const PRODUCT_TYPES = [
  "Áo thun Cổ tròn",
  "Áo thun Form rộng",
  "Áo thun Tay dài",
  "Hoodie Nỉ bông",
] as const;
const GENDER_OPTIONS = ["Unisex", "Nam", "Nữ"] as const;
const STYLE_OPTIONS = [
  "Áo thun Cotton Dày Heavyweight",
  "Áo thun Basic Thoáng Mát",
  "Áo thun Premium Compact",
] as const;

export function Detail({
  product,
  onAdd,
  onSelect,
}: {
  product: Product;
  onAdd: (payload: {
    productId: number;
    color: string;
    colorHex: string;
    size: string;
    printSide: "Mặt trước" | "Mặt sau";
    blankStyle: string;
    quantity: number;
  }) => void;
  onSelect: (id: number) => void;
}) {
  const [productType, setProductType] = useState<string>(PRODUCT_TYPES[0]);
  const [gender, setGender] = useState<string>(GENDER_OPTIONS[0]);
  const [shirtStyle, setShirtStyle] = useState<string>(STYLE_OPTIONS[0]);
  const [color, setColor] = useState<string>(COLOR_SWATCHES[0].name);
  const [colorHex, setColorHex] = useState<string>(COLOR_SWATCHES[0].hex);
  const [printSide, setPrintSide] = useState<"Mặt trước" | "Mặt sau">("Mặt trước");
  const [size, setSize] = useState("L");
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [liked, setLiked] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sizeModalOpen, setSizeModalOpen] = useState(false);
  const [phase2ModalOpen, setPhase2ModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"desc" | "details" | "policy">("desc");
  const [activeThumb, setActiveThumb] = useState(0);
  const [previewMode, setPreviewMode] = useState<"photo" | "2d">("photo");

  const gallery = [
    product.image,
    photos[(product.id + 1) % photos.length],
    photos[(product.id + 2) % photos.length],
  ];

  const sameArtist = products
    .filter((item) => item.id !== product.id && item.designer === product.designer)
    .concat(products.filter((item) => item.id !== product.id && item.designer !== product.designer))
    .slice(0, 4);

  return (
    <main className="detail-page">
      <div className="breadcrumbs">
        Cửa hàng / {product.category} / <b>{product.name}</b>
      </div>

      <div className="detail-layout tf-pdp-layout">
        {/* Left Column: TeeFury 2-Col Gallery (Left gutter Share/Heart + Square Photo) */}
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
                aria-label="Yêu thích"
                className={liked ? "liked" : ""}
                onClick={() => setLiked((v) => !v)}
              >
                <Icon name="heart" size={17} />
              </button>
            </div>

            <div className="main-photo tf-main-photo tc-pdp-mockup-stage">
              {previewMode === "2d" ? (
                <div style={{ display: "grid", placeItems: "center", width: "100%", height: "100%", background: "#f7f9fa", padding: 24 }}>
                  <MockupCanvas
                    shirtColor={colorHex}
                    artworkSrc={product.image}
                    artworkAlt={`Ướm mẫu ${product.name} lên áo ${color}`}
                    printSide={printSide}
                    showSafeZone={false}
                  />
                </div>
              ) : (
                <img src={gallery[activeThumb] || product.image} alt={`Áo thun ${product.name}`} />
              )}
              <div className="tc-mockup-overlay-pill">
                <i style={{ backgroundColor: colorHex }} />
                <span>
                  Xem trước 2D · {color} · {printSide} · Size {size}
                </span>
              </div>
            </div>
          </div>

          <div className="tc-pdp-side-switch">
            <span>Vùng in &amp; Ướm áo:</span>
            <div>
              <button
                className={previewMode === "photo" ? "active" : ""}
                onClick={() => setPreviewMode("photo")}
              >
                Ảnh mẫu
              </button>
              <button
                className={previewMode === "2d" ? "active" : ""}
                onClick={() => setPreviewMode("2d")}
              >
                Ướm màu 2D
              </button>
              {(["Mặt trước", "Mặt sau"] as const).map((side) => (
                <button
                  key={side}
                  className={printSide === side ? "active" : ""}
                  onClick={() => {
                    setPrintSide(side);
                    setPreviewMode("2d");
                  }}
                >
                  {side}
                </button>
              ))}
            </div>
          </div>

          <div className="tf-thumbs-row">
            {gallery.map((src, i) => (
              <button
                key={i}
                className={activeThumb === i ? "active" : ""}
                onClick={() => setActiveThumb(i)}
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
                Ủng hộ họa sĩ độc lập <b>{product.designer}</b> trên từng đơn hàng · In DTG Cotton
                compact 250gsm.
              </span>
            </div>
          </div>
        </div>

        {/* Right Column: TeeFury Buy Box */}
        <div className="detail-info tf-buy-box">
          <div className="tf-pdp-top-meta">
            <span className="tf-artist-credit">
              <Icon name="edit" size={15} /> bởi {product.designer}
            </span>
            <span className="tf-top-seller-badge">★ Bán chạy</span>
          </div>

          <h1>{product.name}</h1>

          <div className="tf-price-row tf-pdp-price">
            <strong className="tf-sale-price">{formatPrice(product.price)}</strong>
            <span className="tf-regular-price">{formatPrice(product.price + 60000)}</span>
          </div>

          <div className="tf-option-block">
            <div className="tf-pdp-type-links">
              <span className="active">Áo thun ▾</span>
              <span>Phôi nặng ▾</span>
              <span>Áo khoác ▾</span>
            </div>
            <div className="fit-pill-list tf-fit-grid-2col">
              {PRODUCT_TYPES.map((type) => (
                <button
                  key={type}
                  className={productType === type ? "active" : ""}
                  onClick={() => setProductType(type)}
                >
                  <Icon name="image" size={15} />
                  <span>{type}</span>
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
                onChange={(e) => setGender(e.target.value)}
              >
                {GENDER_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label>Dòng phôi áo</label>
              <select
                className="tf-teal-select"
                value={shirtStyle}
                onChange={(e) => setShirtStyle(e.target.value)}
              >
                {STYLE_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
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
                </button>
              ))}
            </div>
          </div>

          <div className="tf-cart-action-row">
            <div className="qty">
              <button onClick={() => setQuantity(Math.max(1, quantity - 1))}>−</button>
              <b>{quantity}</b>
              <button onClick={() => setQuantity(Math.min(99, quantity + 1))}>+</button>
            </div>
            <button
              className="add-main"
              onClick={() => {
                onAdd({
                  productId: product.id,
                  color,
                  colorHex,
                  size,
                  printSide,
                  blankStyle: `${productType} · ${shirtStyle}`,
                  quantity,
                });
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

          <button className="tc-phase2-teaser-btn" onClick={() => setPhase2ModalOpen(true)}>
            <span>
              <Icon name="upload" size={16} /> Tải ảnh cá nhân lên áo
            </span>
            <em className="phase2-badge">Sắp ra mắt</em>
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
                className={activeTab === "policy" ? "active" : ""}
                onClick={() => setActiveTab("policy")}
              >
                Đổi trả 7 ngày
              </button>
            </div>

            {activeTab === "desc" && (
              <div className="tf-pdp-tab-body">
                <p>
                  <b>{product.name}</b> nằm trong bộ sưu tập {product.category} với dòng phôi{" "}
                  <b>{shirtStyle}</b> ({gender}). Tác phẩm được sáng tạo bởi nghệ sĩ độc lập{" "}
                  <b>{product.designer}</b>.
                </p>
              </div>
            )}

            {activeTab === "details" && (
              <div className="tf-pdp-tab-body">
                <ul>
                  <li>Chất liệu: 100% Cotton compact 250gsm thoáng khí, co giãn nhẹ, đứng phom.</li>
                  <li>In trực tiếp lên vải (DTG), mực thân thiện môi trường, bền màu sau nhiều lần giặt.</li>
                  <li>Sản xuất mới theo từng đơn hàng trong 2–3 ngày làm việc.</li>
                  <li>Bảo quản: Lộn trái áo khi giặt dưới 30°C, không ủi trực tiếp lên hình in.</li>
                </ul>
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
          {sameArtist.map((item) => (
            <ProductCard
              key={item.id}
              product={item}
              onSelect={() => onSelect(item.id)}
              onAdd={() =>
                onAdd({
                  productId: item.id,
                  color: COLOR_SWATCHES[0].name,
                  colorHex: COLOR_SWATCHES[0].hex,
                  size: "L",
                  printSide: "Mặt trước",
                  blankStyle: PRODUCT_TYPES[0],
                  quantity: 1,
                })
              }
            />
          ))}
        </div>
      </section>

      <Modal open={sizeModalOpen} onClose={() => setSizeModalOpen(false)}>
        <p className="page-kicker">Hướng dẫn chọn kích thước</p>
        <h2>Bảng size phôi áo {shirtStyle}</h2>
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

      <Modal open={phase2ModalOpen} onClose={() => setPhase2ModalOpen(false)}>
        <span className="phase2-badge" style={{ marginBottom: "10px", display: "inline-flex" }}>
          Tính năng sắp ra mắt
        </span>
        <h2>Tải ảnh cá nhân lên áo</h2>
        <p style={{ color: "var(--color-text-secondary)", marginTop: "8px", lineHeight: 1.6 }}>
          Tính năng cho phép khách hàng tự tải hình ảnh cá nhân và đưa đơn qua hàng đợi kiểm duyệt
          trước khi in đang được phát triển. Ở phiên bản hiện tại, bạn có thể chọn mua từ
          bộ sưu tập mẫu đã được kiểm duyệt sẵn.
        </p>
        <div className="review-dialog-actions" style={{ marginTop: "16px" }}>
          <button className="primary dark" onClick={() => setPhase2ModalOpen(false)}>
            Đóng
          </button>
        </div>
      </Modal>
    </main>
  );
}
