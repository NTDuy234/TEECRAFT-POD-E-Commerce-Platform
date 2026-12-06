import { useState } from "react";
import type { Role, View } from "../../app/navigation";
import { Icon } from "../ui/Icon";

export function Header({
  role,
  setRole,
  cartCount,
  setView,
  view,
  demoMode,
  setDemoMode,
}: {
  role: Role;
  setRole: (r: Role) => void;
  cartCount: number;
  setView: (v: View) => void;
  view: View;
  demoMode: boolean;
  setDemoMode: (v: boolean) => void;
}) {
  const [open, setOpen] = useState(false);

  const switchRole = (nextRole: Role) => {
    setRole(nextRole);
    if (nextRole === "store") {
      setView("home");
    }
    setOpen(false);
  };

  return (
    <>
      <div className="tc-role-bar">
        <span className="tc-role-bar-label">
          Chế độ xem tài khoản:
        </span>
        <div className="tc-role-pills" role="tablist" aria-label="Chuyển vai trò xem">
          <button
            className={role === "store" ? "active" : ""}
            onClick={() => switchRole("store")}
          >
            Khách hàng
          </button>
          <button
            className={role === "designer" ? "active" : ""}
            onClick={() => switchRole("designer")}
          >
            Nhà thiết kế
          </button>
          <button
            className={role === "admin" ? "active" : ""}
            onClick={() => switchRole("admin")}
          >
            Quản trị viên
          </button>
          <button
            className={role === "factory" ? "active" : ""}
            onClick={() => switchRole("factory")}
          >
            Xưởng in đối tác
          </button>
          <button
            type="button"
            className={demoMode ? "active" : ""}
            style={{
              marginLeft: 8,
              borderStyle: "dashed",
              background: demoMode ? "var(--brand-cta)" : "transparent",
              color: demoMode ? "#ffffff" : "var(--color-text-secondary)",
            }}
            onClick={() => setDemoMode(!demoMode)}
            title="Bật/tắt các nút kiểm thử nhanh cho buổi demo"
          >
            Chế độ mô phỏng demo: {demoMode ? "Bật" : "Tắt"}
          </button>
        </div>
      </div>

      {role === "store" ? (
        <header className="teefury-header">
          <button
            className="mobile-menu"
            onClick={() => setOpen(!open)}
            aria-label="Mở trình đơn"
          >
            <Icon name={open ? "close" : "menu"} />
          </button>
          <button
            className="logo teefury-logo"
            onClick={() => setView("home")}
          >
            TEE<span>CRAFT</span>
            <b>.</b>
          </button>
          <nav className={open ? "open" : ""}>
            <button
              onClick={() => {
                setView("home");
                setOpen(false);
              }}
              className={view === "home" ? "active" : ""}
            >
              Trang chủ
            </button>
            <button
              onClick={() => {
                setView("products");
                setOpen(false);
              }}
              className={view === "products" || view === "detail" ? "active" : ""}
            >
              Sản phẩm
            </button>
            <button
              onClick={() => {
                setView("tracking");
                setOpen(false);
              }}
              className={view === "tracking" ? "active" : ""}
            >
              Tra cứu đơn
            </button>
            <button
              onClick={() => {
                setView("returns");
                setOpen(false);
              }}
              className={view === "returns" ? "active" : ""}
            >
              Đổi trả
            </button>
          </nav>
          <div className="header-actions teefury-actions">
            <button
              aria-label="Tìm kiếm sản phẩm"
              title="Tìm kiếm"
              onClick={() => setView("products")}
            >
              <Icon name="search" size={18} />
            </button>
            <button
              aria-label="Đơn hàng của tôi"
              title="Đơn hàng của tôi"
              className="hide-mobile"
              onClick={() => setView("my-orders")}
            >
              <Icon name="orders" size={18} />
            </button>
            <button
              aria-label="Tài khoản & Sổ địa chỉ"
              title="Tài khoản & Sổ địa chỉ"
              className="hide-mobile"
              onClick={() => setView("account")}
            >
              <Icon name="user" size={18} />
            </button>
            <button
              aria-label="Giỏ hàng"
              title="Giỏ hàng"
              onClick={() => setView("cart")}
              className="cart-icon"
            >
              <Icon name="bag" size={18} />
              {cartCount > 0 && <i>{cartCount}</i>}
            </button>
          </div>
        </header>
      ) : (
        <header className="tc-portal-header">
          <div className="tc-portal-left">
            <button
              className="logo"
              onClick={() => switchRole("store")}
              title="Về trang chủ Cửa hàng"
            >
              TEE<span>CRAFT</span>
              <b>.</b>
            </button>
            <span className="tc-portal-badge">
              {role === "designer"
                ? "Kênh Nhà thiết kế"
                : role === "factory"
                  ? "Kênh Xưởng in đối tác"
                  : "Trung tâm Quản trị & Hậu mãi"}
            </span>
          </div>
          <button className="outline tc-portal-back" onClick={() => switchRole("store")}>
            Xem Cửa hàng <Icon name="arrow" size={15} />
          </button>
        </header>
      )}
    </>
  );
}
