import type { ReactNode } from "react";
import { useApp } from "../../../app/AppProvider";
import type { View } from "../../../app/navigation";
import { Icon } from "../../../components/ui/Icon";

export function ShopeeBuyerShell({
  activeView,
  setView,
  children,
}: {
  activeView: "account" | "my-orders" | "tracking" | "returns";
  setView: (v: View) => void;
  children: ReactNode;
}) {
  const { authUser, logoutUser } = useApp();
  const displayName = authUser?.fullName || "Khách TeeCraft";
  const initials = displayName
    .split(" ")
    .filter(Boolean)
    .slice(-2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("") || "KH";

  return (
    <div className="tc-shopee-buyer-bg">
      <div className="tc-shopee-shell">
        <aside className="tc-shopee-sidebar">
          <div className="tc-shopee-profile">
            <div className="tc-shopee-avatar">{initials}</div>
            <div>
              <b>{displayName}</b>
              <button type="button" onClick={() => setView("account")}>
                <Icon name="edit" size={12} /> {authUser ? "Hồ sơ của tôi" : "Đăng nhập ngay"}
              </button>
            </div>
          </div>

          <nav className="tc-shopee-nav" aria-label="Tài khoản khách hàng">
            <button
              type="button"
              className={activeView === "account" ? "active" : ""}
              onClick={() => setView("account")}
            >
              <Icon name="user" size={16} />
              <span>Tài Khoản Của Tôi</span>
            </button>
            <button
              type="button"
              className={activeView === "my-orders" ? "active" : ""}
              onClick={() => setView("my-orders")}
            >
              <Icon name="orders" size={16} />
              <span>Đơn Mua</span>
            </button>
            <button
              type="button"
              className={activeView === "tracking" ? "active" : ""}
              onClick={() => setView("tracking")}
            >
              <Icon name="truck" size={16} />
              <span>Theo dõi đơn hàng</span>
            </button>
            <button
              type="button"
              className={activeView === "returns" ? "active" : ""}
              onClick={() => setView("returns")}
            >
              <Icon name="alert" size={16} />
              <span>Đổi Trả / Hoàn Tiền</span>
            </button>
            {authUser && (
              <button
                type="button"
                onClick={logoutUser}
                style={{ color: "var(--color-danger)" }}
              >
                <Icon name="close" size={16} />
                <span>Đăng xuất</span>
              </button>
            )}
          </nav>
        </aside>

        <div className="tc-shopee-main">{children}</div>
      </div>
    </div>
  );
}
