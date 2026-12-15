import type { View } from "../../app/navigation";
import type { PolicySlug } from "../../features/storefront";
import { Button } from "../ui/Button";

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
        <Button onClick={() => (onFilterProducts ? onFilterProducts({}) : setView("products"))}>
          Tất cả sản phẩm
        </Button>
        <Button
          onClick={() =>
            onFilterProducts ? onFilterProducts({ sort: "new" }) : setView("products")
          }
        >
          Sản phẩm mới
        </Button>
        <Button
          onClick={() =>
            onFilterProducts ? onFilterProducts({ sort: "popular" }) : setView("products")
          }
        >
          Bộ sưu tập
        </Button>
      </div>
      <div className="footer-column">
        <b>Hỗ trợ</b>
        <Button onClick={() => setView("tracking")}>Theo dõi đơn hàng</Button>
        <Button onClick={() => setView("returns")}>Đổi trả & hoàn tiền</Button>
        <Button onClick={() => (onOpenPolicy ? onOpenPolicy("sizing") : setView("products"))}>
          Hướng dẫn chọn kích thước
        </Button>
      </div>
      <div className="footer-column contact">
        <b>Liên hệ</b>
        <span>1900 6868</span>
        <span>hotro@teecraft.vn</span>
        <span>125 Nguyễn Trãi, Quận 1, TP. Hồ Chí Minh</span>
      </div>
      <div className="footer-bottom">
        <small>© 2026 TeeCraft. Nền tảng in theo yêu cầu Việt Nam.</small>
        <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
          <button
            type="button"
            style={{
              background: "none",
              border: 0,
              color: "inherit",
              padding: 0,
              cursor: "pointer",
              textDecoration: "underline",
            }}
            onClick={() => (onOpenPolicy ? onOpenPolicy("privacy") : setView("policy"))}
          >
            Chính sách bảo mật
          </button>
          <span>·</span>
          <button
            type="button"
            style={{
              background: "none",
              border: 0,
              color: "inherit",
              padding: 0,
              cursor: "pointer",
              textDecoration: "underline",
            }}
            onClick={() => (onOpenPolicy ? onOpenPolicy("terms") : setView("policy"))}
          >
            Điều khoản sử dụng
          </button>
          <span>·</span>
          <button
            type="button"
            style={{
              background: "none",
              border: 0,
              color: "inherit",
              padding: 0,
              cursor: "pointer",
              textDecoration: "underline",
            }}
            onClick={() => (onOpenPolicy ? onOpenPolicy("shipping") : setView("policy"))}
          >
            Chính sách vận chuyển
          </button>
        </span>
      </div>
    </footer>
  );
}
