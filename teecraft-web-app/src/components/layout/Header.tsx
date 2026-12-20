import { useEffect, useRef, useState } from "react";
import type { Role, View } from "../../app/navigation";
import { formatPrice, products as baseProducts, type Product } from "../../data/products.mock";
import {
  canRoleAccessPortal,
  fetchShopProductsApi,
  roleToPortal,
  type ApiAuthUser,
} from "../../services/api.client";
import { mapApiProductToUiProduct } from "../../services/catalog.adapter";
import { Icon } from "../ui/Icon";

export function Header({
  role,
  setRole,
  authUser,
  onLogout,
  cartCount,
  setView,
  view,
  demoMode: _demoMode,
  setDemoMode: _setDemoMode,
  backendOnline = false,
  backendProductCount: _backendProductCount = null,
  catalogProducts = baseProducts,
  onSelectProduct,
  onSearchClick: _onSearchClick,
  onFilterProducts,
  onCartClick,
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
  catalogProducts?: Product[];
  onSelectProduct?: (id: number, prodObj?: Product) => void;
  onSearchClick?: () => void;
  onFilterProducts?: (preset: { category?: string; sort?: string; search?: string }) => void;
  onCartClick?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Product[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!searchOpen) return;
    const tFocus = window.setTimeout(() => searchInputRef.current?.focus(), 40);
    return () => window.clearTimeout(tFocus);
  }, [searchOpen]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!searchOpen || q.length < 2) {
      setSearchResults([]);
      setSearchLoading(false);
      return;
    }

    let active = true;
    const timer = window.setTimeout(() => {
      if (!backendOnline) {
        const lower = q.toLowerCase();
        setSearchResults(
          catalogProducts
            .filter(
              (p) =>
                p.name.toLowerCase().includes(lower) ||
                p.designer.toLowerCase().includes(lower),
            )
            .slice(0, 6),
        );
        return;
      }
      setSearchLoading(true);
      fetchShopProductsApi({ search: q, page: 1, pageSize: 6 })
        .then((res) => {
          if (!active) return;
          setSearchResults(res.items.map((it, idx) => mapApiProductToUiProduct(it, idx)));
        })
        .catch(() => {
          if (active) setSearchResults([]);
        })
        .finally(() => {
          if (active) setSearchLoading(false);
        });
    }, 220);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [searchOpen, searchQuery, backendOnline, catalogProducts]);

  const handleSubmitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    setSearchOpen(false);
    if (onFilterProducts) {
      onFilterProducts({ search: q });
    } else {
      setView("products");
    }
  };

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
        <>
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
            {[
              { label: "Sản phẩm", preset: { category: "Tất cả", sort: "popular" } },
              { label: "Anime", preset: { category: "Anime & Manga" } },
              { label: "Gaming", preset: { category: "Gaming & Pop Culture" } },
              { label: "Phim ảnh", preset: { category: "Phim ảnh & Văn hóa đại chúng" } },
              { label: "Nghệ thuật", preset: { category: "Nghệ thuật & Minh họa" } },
              { label: "Thiên nhiên", preset: { category: "Thiên nhiên & Động vật" } },
            ].map((navItem) => (
              <button
                key={navItem.label}
                onClick={() => {
                  if (onFilterProducts) {
                    onFilterProducts(navItem.preset);
                  } else {
                    setView("products");
                  }
                  setOpen(false);
                }}
              >
                {navItem.label}
              </button>
            ))}
            <button
              onClick={() => {
                setView("tracking");
                setOpen(false);
              }}
              className={`show-mobile-only ${view === "tracking" ? "active" : ""}`}
            >
              Tra cứu đơn
            </button>
            <button
              onClick={() => {
                setView("returns");
                setOpen(false);
              }}
              className={`show-mobile-only ${view === "returns" ? "active" : ""}`}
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
              type="button"
              aria-label="Tìm kiếm sản phẩm"
              aria-expanded={searchOpen}
              title="Tìm kiếm"
              onClick={() => setSearchOpen((prev) => !prev)}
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
              onClick={() => (onCartClick ? onCartClick() : setView("cart"))}
              className="cart-icon"
            >
              <Icon name="bag" size={17} />
              {cartCount > 0 && <i>{cartCount}</i>}
            </button>

            {authUser ? (
              <div className="hide-mobile tc-header-auth-bar">
                {isStaff && (
                  <>
                    <button
                      type="button"
                      className="tf-header-link tf-header-link-bold"
                      onClick={() => switchRole(staffPortal)}
                    >
                      {staffPortal === "designer"
                        ? "Kênh Thiết kế"
                        : staffPortal === "factory"
                          ? "Cổng Xưởng in"
                          : "Trang Quản trị"}
                    </button>
                    <span className="tf-header-sep" aria-hidden="true">
                      |
                    </span>
                  </>
                )}
                <button
                  type="button"
                  aria-label="Hồ sơ & Sổ địa chỉ"
                  title={`${authUser.fullName} — Hồ sơ & Sổ địa chỉ`}
                  onClick={() => setView("account")}
                >
                  <Icon name="user" size={18} />
                </button>
                <button
                  type="button"
                  className="tf-header-link"
                  onClick={onLogout}
                  title="Đăng xuất"
                >
                  Đăng xuất
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="hide-mobile tf-header-link"
                onClick={() => setView("account")}
              >
                Đăng nhập / Đăng ký
              </button>
            )}
          </div>
        </header>
        {searchOpen && (
          <div className="tf-header-search-bar">
            <form className="tf-header-search-form" onSubmit={handleSubmitSearch}>
              <div className="tf-header-search-input-wrap">
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setSearchOpen(false);
                  }}
                  placeholder="Tìm kiếm mẫu áo, tác giả..."
                  aria-label="Nhập từ khóa tìm kiếm sản phẩm"
                />
                <button
                  type="button"
                  className="tf-header-search-close"
                  aria-label="Đóng thanh tìm kiếm"
                  onClick={() => setSearchOpen(false)}
                >
                  ×
                </button>
              </div>
              {searchQuery.trim().length >= 2 && (
                <div className="tf-header-search-dropdown">
                  {searchLoading ? (
                    <div style={{ padding: "14px 16px", fontSize: 13.5, color: "#444" }}>
                      Đang tìm kiếm...
                    </div>
                  ) : searchResults.length === 0 ? (
                    <div style={{ padding: "14px 16px", fontSize: 13.5, color: "#444" }}>
                      Không tìm thấy mẫu nào cho “{searchQuery.trim()}”.
                    </div>
                  ) : (
                    <>
                      {searchResults.map((item) => (
                        <button
                          key={item.apiProductId || item.id}
                          type="button"
                          className="tf-header-search-item"
                          onClick={() => {
                            setSearchOpen(false);
                            if (onSelectProduct) {
                              onSelectProduct(item.id, item);
                            } else {
                              setView("detail");
                            }
                          }}
                        >
                          <img src={item.image} alt={item.name} />
                          <div>
                            <b>{item.name}</b>
                            <small>Tác giả: {item.designer}</small>
                          </div>
                          <strong>{formatPrice(item.price)}</strong>
                        </button>
                      ))}
                      <button type="submit" className="tf-header-search-all">
                        Xem tất cả kết quả cho “{searchQuery.trim()}” →
                      </button>
                    </>
                  )}
                </div>
              )}
            </form>
          </div>
        )}
        </>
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
                  fontSize: 13,
                  fontWeight: 600,
                  color: "#ffffff",
                  marginLeft: 6,
                }}
              >{authUser.fullName}
              </span>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "nowrap" }}>
            <button
              type="button"
              className="tf-portal-link"
              onClick={() => switchRole("store")}
            >
              Xem Cửa hàng <Icon name="arrow" size={15} />
            </button>
            <button
              type="button"
              className="tf-portal-link"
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
