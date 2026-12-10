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
  const [roleDrawerOpen, setRoleDrawerOpen] = useState(false);

  const switchRole = (nextRole: Role) => {
    setRole(nextRole);
    if (nextRole === "store") {
      setView("home");
    }
    setOpen(false);
    setRoleDrawerOpen(false);
  };

  const roleLabel =
    role === "store"
      ? "Khách hàng"
      : role === "designer"
        ? "Nhà thiết kế"
        : role === "admin"
          ? "Quản trị viên"
          : "Xưởng in đối tác";

  return (
    <>
      {role === "store" ? (
        <header className="teefury-header">
          <button
            className="mobile-menu"
            onClick={() => setOpen(!open)}
            aria-label="Mở trình đơn"
          >
            <Icon name={open ? "close" : "menu"} />
          </button>
          <button className="logo teefury-logo" onClick={() => setView("home")}>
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
              Áo thun POD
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
              <Icon name="search" size={17} />
            </button>
            <button
              aria-label="Đơn hàng của tôi"
              title="Đơn hàng của tôi"
              className="hide-mobile"
              onClick={() => setView("my-orders")}
            >
              <Icon name="orders" size={17} />
            </button>
            <button
              aria-label="Tài khoản & Sổ địa chỉ"
              title="Tài khoản & Sổ địa chỉ"
              className="hide-mobile"
              onClick={() => setView("account")}
            >
              <Icon name="user" size={17} />
            </button>
            <button
              aria-label="Giỏ hàng"
              title="Giỏ hàng"
              onClick={() => setView("cart")}
              className="cart-icon"
            >
              <Icon name="bag" size={17} />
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

      {/* Compact floating Role & Demo Mode Switcher so top Header stays 100% clean */}
      <div className="tc-role-fab-wrap">
        {roleDrawerOpen && (
          <div className="tc-role-popover" role="dialog" aria-label="Chuyển vai trò xem">
            <div className="tc-role-popover-head">
              <b>Chuyển vai trò hệ thống</b>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setRoleDrawerOpen(false)}
              >
                <Icon name="close" size={14} />
              </button>
            </div>
            <div className="tc-role-popover-list">
              {(
                [
                  ["store", "Khách hàng (Cửa hàng)"],
                  ["designer", "Nhà thiết kế (Studio)"],
                  ["admin", "Quản trị viên (Sàn)"],
                  ["factory", "Xưởng in đối tác"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={role === key ? "active" : ""}
                  onClick={() => switchRole(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={`tc-demo-switch-btn ${demoMode ? "active" : ""}`}
              onClick={() => setDemoMode(!demoMode)}
            >
              Chế độ mô phỏng demo: <b>{demoMode ? "Bật" : "Tắt"}</b>
            </button>
          </div>
        )}
        <button
          type="button"
          className="tc-role-fab"
          onClick={() => setRoleDrawerOpen((v) => !v)}
          title="Chuyển vai trò xem (Khách hàng / Nhà thiết kế / Quản trị / Xưởng in)"
        >
          <Icon name="user" size={14} />
          <span>Vai trò: {roleLabel}</span>
          {demoMode && <em className="tc-fab-demo-dot">DEMO</em>}
        </button>
      </div>
    </>
  );
}
