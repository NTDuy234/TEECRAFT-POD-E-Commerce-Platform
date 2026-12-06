import type { View } from "../../app/navigation";
import { Button } from "../ui/Button";

export function Footer({ setView }: { setView: (view: View) => void }) {
  return (
    <footer>
      <div className="footer-brand">
        <div className="logo light">
          TEE<span>CRAFT</span>
          <b>.</b>
        </div>
        <p>Thiết kế Việt. Chất riêng của bạn.</p>
        <span>
          TeeCraft kết nối cộng đồng họa sĩ và nhà thiết kế độc lập Việt Nam với những người yêu áo
          thun đồ họa in theo yêu cầu.
        </span>
      </div>
      <div className="footer-column">
        <b>Mua sắm</b>
        <Button onClick={() => setView("products")}>Tất cả sản phẩm</Button>
        <Button onClick={() => setView("products")}>Sản phẩm mới</Button>
        <Button onClick={() => setView("products")}>Bộ sưu tập</Button>
      </div>
      <div className="footer-column">
        <b>Hỗ trợ</b>
        <Button onClick={() => setView("tracking")}>Theo dõi đơn hàng</Button>
        <Button onClick={() => setView("returns")}>Đổi trả & hoàn tiền</Button>
        <Button onClick={() => setView("products")}>Hướng dẫn chọn kích thước</Button>
      </div>
      <div className="footer-column contact">
        <b>Liên hệ</b>
        <span>1900 6868</span>
        <span>hotro@teecraft.vn</span>
        <span>125 Nguyễn Trãi, Quận 1, TP. Hồ Chí Minh</span>
      </div>
      <div className="footer-bottom">
        <small>© 2026 TeeCraft. Nền tảng in theo yêu cầu Việt Nam.</small>
        <span>Chính sách bảo mật · Điều khoản sử dụng · Chính sách vận chuyển</span>
      </div>
    </footer>
  );
}
