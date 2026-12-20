import type { View } from "../../app/navigation";
import type { PolicySlug } from "../../features/storefront";
import { Icon } from "../ui/Icon";

export function Footer({
  setView,
  onFilterProducts,
  onOpenPolicy,
}: {
  setView: (view: View) => void;
  onFilterProducts?: (preset: { category?: string; sort?: string }) => void;
  onOpenPolicy?: (slug: PolicySlug) => void;
}) {
  return (
    <>
      <section className="tf-trust-bar" aria-label="Cam kết dịch vụ">
        <div className="tf-trust-bar-inner">
          <div className="tf-trust-item">
            <span className="tf-trust-icon">
              <Icon name="truck" size={22} />
            </span>
            <div>
              <b>Giao hàng toàn quốc</b>
              <small>Miễn phí vận chuyển cho đơn từ 499.000 ₫</small>
            </div>
          </div>
          <div className="tf-trust-item">
            <span className="tf-trust-icon">
              <Icon name="shield" size={22} />
            </span>
            <div>
              <b>Thanh toán an toàn</b>
              <small>Hỗ trợ VNPay, VietQR và COD khi nhận hàng</small>
            </div>
          </div>
          <div className="tf-trust-item">
            <span className="tf-trust-icon">
              <Icon name="check" size={22} />
            </span>
            <div>
              <b>In mới tại xưởng Việt Nam</b>
              <small>Kiểm tra kỹ từng áo, đổi trả miễn phí 7 ngày</small>
            </div>
          </div>
        </div>
      </section>
      <footer className="site-footer">
        <div className="tf-footer-grid">
          <div className="footer-brand">
            <div className="logo light">
              TEE<span>CRAFT</span>
              <b>.</b>
            </div>
            <p>Mặc chất riêng. Kể câu chuyện của bạn.</p>
            <span>
              Nền tảng áo thun thiết kế in theo yêu cầu — nơi kết nối các tác giả sáng tạo với người
              yêu thời trang cá tính.
            </span>
          </div>
          <div className="footer-column">
            <b>Mua sắm</b>
            <button
              type="button"
              className="tf-footer-link"
              onClick={() => (onFilterProducts ? onFilterProducts({}) : setView("products"))}
            >
              Tất cả sản phẩm
            </button>
            <button
              type="button"
              className="tf-footer-link"
              onClick={() =>
                onFilterProducts ? onFilterProducts({ sort: "new" }) : setView("products")
              }
            >
              Sản phẩm mới
            </button>
            <button
              type="button"
              className="tf-footer-link"
              onClick={() =>
                onFilterProducts ? onFilterProducts({ sort: "popular" }) : setView("products")
              }
            >
              Bộ sưu tập bán chạy
            </button>
          </div>
          <div className="footer-column">
            <b>Hỗ trợ</b>
            <button type="button" className="tf-footer-link" onClick={() => setView("tracking")}>
              Theo dõi đơn hàng
            </button>
            <button type="button" className="tf-footer-link" onClick={() => setView("returns")}>
              Đổi trả &amp; hoàn tiền
            </button>
            <button
              type="button"
              className="tf-footer-link"
              onClick={() => (onOpenPolicy ? onOpenPolicy("sizing") : setView("products"))}
            >
              Hướng dẫn chọn size
            </button>
          </div>
          <div className="footer-column contact">
            <b>Liên hệ</b>
            <a href="tel:19006868">1900 6868</a>
            <a href="mailto:hotro@teecraft.vn">hotro@teecraft.vn</a>
            <span>125 Nguyễn Trãi, Quận 1, TP. Hồ Chí Minh</span>
          </div>
        </div>
        <div className="footer-bottom">
          <small>© 2026 TeeCraft. Nền tảng áo thun thiết kế theo yêu cầu.</small>
          <span className="tf-footer-legal">
            <button
              type="button"
              className="tf-footer-link"
              onClick={() => (onOpenPolicy ? onOpenPolicy("privacy") : setView("policy"))}
            >
              Chính sách bảo mật
            </button>
            <span>|</span>
            <button
              type="button"
              className="tf-footer-link"
              onClick={() => (onOpenPolicy ? onOpenPolicy("terms") : setView("policy"))}
            >
              Điều khoản sử dụng
            </button>
            <span>|</span>
            <button
              type="button"
              className="tf-footer-link"
              onClick={() => (onOpenPolicy ? onOpenPolicy("shipping") : setView("policy"))}
            >
              Chính sách vận chuyển
            </button>
          </span>
        </div>
      </footer>
    </>
  );
}
