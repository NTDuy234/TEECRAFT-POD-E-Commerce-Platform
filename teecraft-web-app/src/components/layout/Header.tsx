import { useState } from "react";
import type { Role, View } from "../../app/navigation";
import { canRoleAccessPortal, roleToPortal, type ApiAuthUser } from "../../services/api.client";
import { Icon } from "../ui/Icon";

export function Header({
  role,
  setRole,
  authUser,
  onLogout,
  cartCount,
  setView,
  view,
  demoMode,
  setDemoMode,
  backendOnline = false,
  backendProductCount = null,
  onSearchClick,
}: {
  role: Role;
  setRole: (r: Role) => void;
  authUser: ApiAuthUser | null;
  onLogout: () => void;
  cartCount: number;
  setView: (v: View) => void;
  view: View;
  demoMode: boolean;
  setDemoMode: (v: boolean) => void;
  backendOnline?: boolean;
  backendProductCount?: number | null;
  onSearchClick?: () => void;
}) {
  const [open, setOpen] = useState(false);

  const staffPortal = authUser ? roleToPortal(authUser.role) : "store";
  const isStaff = staffPortal !== "store" && canRoleAccessPortal(staffPortal, authUser?.role);

  const switchRole = (nextRole: Role) => {
    setRole(nextRole);
    if (nextRole === "store") {
      setView("home");
    }
    setOpen(false);
  };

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
            {authUser && (
              <button
                onClick={() => {
                  setView("my-orders");
                  setOpen(false);
                }}
                className={`show-mobile-only ${view === "my-orders" ? "active" : ""}`}
              >
                Đơn hàng của tôi
              </button>
            )}
            <button
              onClick={() => {
                setView("account");
                setOpen(false);
              }}
              className={`show-mobile-only ${view === "account" ? "active" : ""}`}
            >
              {authUser ? `Tài khoản (${authUser.fullName})` : "Đăng nhập / Đăng ký"}
            </button>
            {authUser && (
              <button
                onClick={() => {
                  onLogout();
                  setOpen(false);
                }}
                className="show-mobile-only"
              >
                Đăng xuất
              </button>
            )}
          </nav>

          <div className="header-actions teefury-actions">
            <button
              aria-label="Tìm kiếm sản phẩm"
              title="Tìm kiếm"
              onClick={() => (onSearchClick ? onSearchClick() : setView("products"))}
            >
              <Icon name="search" size={17} />
            </button>
            {authUser && (
              <button
                aria-label="Đơn hàng của tôi"
                title="Đơn hàng của tôi"
                className="hide-mobile"
                onClick={() => setView("my-orders")}
              >
                <Icon name="orders" size={17} />
              </button>
            )}
            <button
              aria-label="Giỏ hàng"
              title="Giỏ hàng"
              onClick={() => setView("cart")}
              className="cart-icon"
            >
              <Icon name="bag" size={17} />
              {cartCount > 0 && <i>{cartCount}</i>}
            </button>

            {authUser ? (
              <div className="hide-mobile tc-header-auth-bar">
                {isStaff && (
                  <button
                    type="button"
                    className="tc-header-pill tc-header-pill-cta"
                    onClick={() => switchRole(staffPortal)}
                  >
                    {staffPortal === "designer"
                      ? "Kênh Thiết kế"
                      : staffPortal === "factory"
                        ? "Cổng Xưởng in"
                        : "Trang Quản trị"}
                  </button>
                )}
                <button
                  type="button"
                  className="tc-header-pill tc-header-pill-glass"
                  onClick={() => setView("account")}
                  title="Hồ sơ & Sổ địa chỉ"
                >
                  <Icon name="user" size={14} />
                  <span>{authUser.fullName.split(" ").slice(-2).join(" ")}</span>
                </button>
                <button
                  type="button"
                  className="tc-header-pill tc-header-pill-glass"
                  onClick={onLogout}
                  title="Đăng xuất"
                >
                  Đăng xuất
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="hide-mobile tc-header-pill tc-header-pill-primary"
                onClick={() => setView("account")}
              >
                <Icon name="user" size={14} />
                <span>Đăng nhập / Đăng ký</span>
              </button>
            )}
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
                  ? "Kênh Xưởng in & Vận hành"
                  : "Trung tâm Quản trị & Hậu mãi"}
            </span>
            {authUser && (
              <span
                style={{
                  fontSize: 12,
                  color: "var(--color-text-secondary)",
                  marginLeft: 6,
                }}
              >
                · {authUser.fullName} ({authUser.role})
              </span>
            )}
            <span
              style={{
                fontSize: 11,
                padding: "3px 8px",
                borderRadius: 999,
                background: backendOnline ? "#dcfce7" : "#f1f5f9",
                color: backendOnline ? "#15803d" : "#64748b",
              }}
            >
              {backendOnline ? `PostgreSQL (${backendProductCount ?? 501} SP)` : "Offline"}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className={demoMode ? "add-main" : "outline"}
              style={{ height: 36, padding: "0 12px", fontSize: 12 }}
              onClick={() => setDemoMode(!demoMode)}
            >
              {demoMode ? "Chế độ Demo: Bật" : "Chế độ Demo: Tắt"}
            </button>
            <button className="outline tc-portal-back" onClick={() => switchRole("store")}>
              Xem Cửa hàng <Icon name="arrow" size={15} />
            </button>
            <button
              type="button"
              className="outline"
              style={{ height: 36, padding: "0 12px", fontSize: 12 }}
              onClick={onLogout}
            >
              Đăng xuất
            </button>
          </div>
        </header>
      )}
    </>
  );
}
