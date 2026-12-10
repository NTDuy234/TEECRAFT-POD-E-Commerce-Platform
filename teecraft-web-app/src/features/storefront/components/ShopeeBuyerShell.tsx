import type { ReactNode } from "react";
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
  return (
    <div className="tc-shopee-buyer-bg">
      <div className="tc-shopee-shell">
        <aside className="tc-shopee-sidebar">
          <div className="tc-shopee-profile">
            <div className="tc-shopee-avatar">KH</div>
            <div>
              <b>khachhang_teecraft</b>
              <button type="button" onClick={() => setView("account")}>
                <Icon name="edit" size={12} /> Sửa Hồ Sơ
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
              <span>Tra Cứu OTP</span>
            </button>
            <button
              type="button"
              className={activeView === "returns" ? "active" : ""}
              onClick={() => setView("returns")}
            >
              <Icon name="alert" size={16} />
              <span>Đổi Trả / Hoàn Tiền</span>
            </button>
          </nav>
        </aside>

        <div className="tc-shopee-main">{children}</div>
      </div>
    </div>
  );
}
