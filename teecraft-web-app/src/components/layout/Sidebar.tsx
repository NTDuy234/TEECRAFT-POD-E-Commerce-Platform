import { Icon } from "../ui/Icon";
import type { IconName } from "../../assets/icons";

export function Sidebar({
  role,
  active,
  setActive,
  pendingApprovalCount = 0,
  failedProductionCount = 0,
  displayName,
  profileLabel,
  onOpenArtistShop,
}: {
  role: "designer" | "admin" | "factory";
  active: string;
  setActive: (x: string) => void;
  pendingApprovalCount?: number;
  failedProductionCount?: number;
  displayName?: string;
  profileLabel?: string;
  onOpenArtistShop?: () => void;
}) {
  const designerGroups: Array<{ label: string; items: Array<[string, IconName]> }> = [
    {
      label: "Sáng tạo & Quản lý mẫu",
      items: [
        ["Tổng quan", "grid"],
        ["Thư viện mẫu", "image"],
        ["Tải mẫu mới", "upload"],
        ["Trạng thái duyệt", "clock"],
        ["Thu nhập tác giả", "lock"],
      ],
    },
  ];

  const factoryGroups: Array<{ label: string; items: Array<[string, IconName]> }> = [
    {
      label: "Điều hành xưởng in",
      items: [
        ["Tổng quan sản xuất", "grid"],
        ["Hàng đợi sản xuất", "orders"],
        ["Yêu cầu hủy & In lại", "refresh"],
        ["Đối soát thu nhập", "lock"],
      ],
    },
  ];

  const adminGroups: Array<{ label: string; items: Array<[string, IconName]> }> = [
    {
      label: "Vận hành & Sản xuất",
      items: [
        ["Tổng quan", "grid"],
        ["Duyệt thiết kế", "image"],
        ["Đơn hàng", "orders"],
        ["Đơn sản xuất", "truck"],
        ["Kết nối xưởng in", "webhook"],
        ["Danh mục & Biến thể", "edit"],
      ],
    },
    {
      label: "Hậu mãi & Tài chính",
      items: [
        ["Vận chuyển", "truck"],
        ["Đổi trả & hoàn tiền", "arrow"],
        ["Tài chính & Đối soát", "lock"],
      ],
    },
  ];

  const groups =
    role === "designer" ? designerGroups : role === "factory" ? factoryGroups : adminGroups;

  const subTitle =
    role === "designer"
      ? "Không gian sáng tạo"
      : role === "factory"
        ? "Đối tác sản xuất POD"
        : "Trung tâm vận hành";

  const heading =
    role === "designer"
      ? "Kênh Designer"
      : role === "factory"
        ? "Kênh Xưởng in"
        : "Quản trị TeeCraft";

  const resolvedName =
    displayName?.trim() ||
    (role === "designer"
      ? "DrMonekers"
      : role === "factory"
        ? "Tài khoản vận hành"
        : "Quản trị viên");
  const avatar = resolvedName
    .split(/\s+/)
    .slice(-2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("") || (role === "designer" ? "DS" : role === "factory" ? "XP" : "QT");
  const userName = resolvedName;
  const userDesc =
    role === "designer"
      ? "Hoa hồng 15% doanh thu áo"
      : role === "factory"
        ? profileLabel
        : "Vận hành & Tài chính";

  return (
    <aside className="side-nav tc-pr-sidebar">
      <div className="tc-pr-workspace-card">
        <span className="tc-pr-ws-avatar">
          {role === "factory" ? <Icon name="factory" size={21} /> : avatar}
        </span>
        <div>
          <b>{heading}</b>
          <small>{subTitle}</small>
        </div>
      </div>
      <nav>
        {groups.map((grp) => (
          <div key={grp.label} className="tc-nav-group">
            <span className="tc-nav-group-label">{grp.label}</span>
            {grp.items.map((x) => (
              <button
                key={x[0]}
                className={active === x[0] ? "active" : ""}
                onClick={() => setActive(x[0])}
              >
                <Icon name={x[1]} size={18} />
                {x[0]}
                {role === "admin" && x[0] === "Duyệt thiết kế" && pendingApprovalCount > 0 && (
                  <i>{pendingApprovalCount}</i>
                )}
                {role === "admin" && x[0] === "Đơn sản xuất" && failedProductionCount > 0 && (
                  <i className="badge-danger">{failedProductionCount}</i>
                )}
              </button>
            ))}
          </div>
        ))}
        {role === "designer" && onOpenArtistShop && (
          <div className="tc-nav-group">
            <span className="tc-nav-group-label">Cửa hàng công khai</span>
            <button type="button" onClick={onOpenArtistShop}>
              <Icon name="bag" size={18} />
              Xem gian hàng tác giả ↗
            </button>
          </div>
        )}
      </nav>
      <div className={role === "factory" ? "profile factory-profile" : "profile"}>
        <span>{avatar}</span>
        <div>
          <b>{userName}</b>
          <small>{userDesc}</small>
        </div>
      </div>
    </aside>
  );
}
