import { useState } from "react";
import type { View } from "../../../app/navigation";
import type { DesignItem } from "../../../domain/design";
import type { CartSelectionItem } from "../../../domain/order";
import { formatPrice, products as baseProducts, type Product } from "../../../data/products.mock";
import { isProductTakenDownByDesign } from "../../../services/catalog.service";
import { AVAILABLE_COUPONS, evaluateCoupon } from "../../../services/coupon.service";
import { Icon } from "../../../components/ui/Icon";
import { EmptyState } from "../../../components/ui/EmptyState";

export function Cart({
  items,
  setItems,
  setView,
  catalogProducts = [],
  designItems = [],
  demoMode = false,
  onUpdateQty,
  onRemoveLine,
  onProceedCheckout,
  appliedCoupon = "",
  onApplyCoupon,
}: {
  items: CartSelectionItem[];
  setItems: (v: CartSelectionItem[]) => void;
  setView: (v: View) => void;
  catalogProducts?: Product[];
  designItems?: DesignItem[];
  demoMode?: boolean;
  onUpdateQty?: (key: string, qty: number) => void;
  onRemoveLine?: (key: string) => void;
  onProceedCheckout?: () => void;
  appliedCoupon?: string;
  onApplyCoupon?: (code: string) => void;
}) {
  const [couponInput, setCouponInput] = useState(appliedCoupon);
  const [couponError, setCouponError] = useState("");
  const enriched = items.map((entry) => {
    const product: Product =
      (entry.apiProductId
        ? catalogProducts.find((p) => p.apiProductId === entry.apiProductId)
        : undefined) ||
      catalogProducts.find((p) => p.id === entry.productId) || {
        id: entry.productId,
        apiProductId: entry.apiProductId,
        name: entry.productName || entry.blankStyle || `Sản phẩm #${entry.productId}`,
        category: "Áo thun POD",
        price: entry.unitPrice ?? 299000,
        designer: "TeeCraft",
        image: entry.productImage || "",
        rating: "4.9",
        sold: 0,
        swatches: [entry.colorHex || "#22252A"],
        tag: "",
      };
    const takenDown = Boolean(
      entry.isTakenDown || isProductTakenDownByDesign(entry.productId, designItems),
    );
    return {
      entry: { ...entry, isTakenDown: takenDown },
      product,
    };
  });

  const hasUnavailable = enriched.some(
    ({ entry }) => !entry.isAvailable || entry.isTakenDown,
  );
  const subtotal = enriched
    .filter(({ entry }) => entry.isAvailable && !entry.isTakenDown)
    .reduce((sum, { entry, product }) => sum + (entry.unitPrice ?? product.price) * entry.quantity, 0);
  const shippingFee = subtotal >= 499000 || subtotal === 0 ? 0 : 30000;
  const promo = evaluateCoupon(appliedCoupon, subtotal, shippingFee);
  const finalTotal = Math.max(subtotal > 0 ? 1000 : 0, subtotal + shippingFee - promo.discountAmount);

  const handleApplyCoupon = (rawCode = couponInput) => {
    const check = evaluateCoupon(rawCode, subtotal, shippingFee);
    if (!check.valid) {
      setCouponError(check.error || "Vui lòng nhập mã ưu đãi hợp lệ.");
      return;
    }
    setCouponError("");
    setCouponInput(check.code);
    onApplyCoupon?.(check.code);
  };

  const updateQty = (key: string, nextQty: number) => {
    if (onUpdateQty) {
      onUpdateQty(key, nextQty);
      return;
    }
    const clamped = Math.max(1, Math.min(99, nextQty));
    setItems(items.map((item) => (item.key === key ? { ...item, quantity: clamped } : item)));
  };

  const toggleDemoUnavailable = () => {
    if (!items.length) return;
    const firstKey = items[0].key;
    setItems(
      items.map((item) =>
        item.key === firstKey
          ? {
              ...item,
              isTakenDown: !item.isTakenDown,
              isAvailable: Boolean(item.isTakenDown),
            }
          : item,
      ),
    );
  };

  return (
    <main className="cart-page">
      <div className="tc-page-title-row">
        <div>
          <div className="page-kicker">Đơn hàng của bạn</div>
          <h1>
            Giỏ hàng <sup>{items.reduce((s, i) => s + i.quantity, 0)}</sup>
          </h1>
        </div>
        {demoMode && items.length > 0 && (
          <button className="outline tc-demo-pill-btn" onClick={toggleDemoUnavailable}>
            {hasUnavailable ? "Khôi phục mẫu hợp lệ" : "Mô phỏng mẫu vừa bị gỡ / ngừng bán"}
          </button>
        )}
      </div>

      {hasUnavailable && (
        <div className="tc-alert-banner danger" style={{ marginBottom: "20px" }}>
          <Icon name="alert" size={18} />
          <div>
            <b>Sản phẩm trong giỏ vừa bị gỡ hoặc tạm ngưng bán, vui lòng cập nhật giỏ hàng</b>
            <p>Bạn cần xóa sản phẩm ngừng bán khỏi giỏ trước khi tiếp tục thanh toán.</p>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState>
          <Icon name="bag" size={42} />
          <h2>Giỏ hàng đang trống</h2>
          <p>Những thiết kế độc bản từ họa sĩ Việt vẫn đang chờ bạn khám phá.</p>
          <button className="primary dark" onClick={() => setView("products")}>
            Tiếp tục mua sắm
          </button>
        </EmptyState>
      ) : (
        <div className="cart-layout">
          <div className="cart-list">
            <div className="tc-cart-col-header">
              <span>Sản phẩm</span>
              <span>Thành tiền</span>
            </div>
            {enriched.map(({ entry, product }) => {
              const blocked = !entry.isAvailable || entry.isTakenDown;
              return (
                <div
                  className={`cart-item ${blocked ? "tc-cart-item-blocked" : ""}`}
                  key={entry.key}
                >
                  <img src={product.image} alt={product.name} />
                  <div>
                    <small>{product.category}</small>
                    <h3>{product.name}</h3>
                    <p>
                      Màu: {entry.color} - Size: {entry.size} - {entry.printSide} - 
                      {entry.blankStyle}
                    </p>
                    {blocked && (
                      <span className="tc-inline-danger-note">
                        Mẫu đã ngừng bán hoặc bị gỡ bản quyền — vui lòng xóa khỏi giỏ
                      </span>
                    )}
                    <div className="qty">
                      <button
                        disabled={entry.quantity <= 1}
                        onClick={() => updateQty(entry.key, entry.quantity - 1)}
                      >
                        −
                      </button>
                      <b>{entry.quantity}</b>
                      <button
                        disabled={entry.quantity >= 99}
                        onClick={() => updateQty(entry.key, entry.quantity + 1)}
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <strong>{formatPrice((entry.unitPrice ?? product.price) * entry.quantity)}</strong>
                  <button
                    className="remove"
                    onClick={() =>
                      onRemoveLine ? onRemoveLine(entry.key) : setItems(items.filter((x) => x.key !== entry.key))
                    }
                  >
                    Xóa
                  </button>
                </div>
              );
            })}
          </div>
          <aside className="summary">
            <h2>Tóm tắt đơn hàng</h2>
            <div className="tc-free-ship-bar">
              <span>
                {subtotal >= 499000
                  ? "Bạn đã đủ điều kiện Miễn phí vận chuyển!"
                  : `Mua thêm ${formatPrice(499000 - subtotal)} để được Miễn phí vận chuyển`}
              </span>
              <div className="tc-free-ship-track">
                <i style={{ width: `${Math.min(100, Math.round((subtotal / 499000) * 100))}%` }} />
              </div>
            </div>
            <div>
              <span>Tạm tính</span>
              <b>{formatPrice(subtotal)}</b>
            </div>
            <div>
              <span>Phí vận chuyển dự kiến</span>
              <b>{shippingFee === 0 ? "Miễn phí" : formatPrice(shippingFee)}</b>
            </div>
            <label>Mã ưu đãi</label>
            <div className="coupon">
              <input
                value={couponInput}
                onChange={(e) => {
                  setCouponInput(e.target.value.toUpperCase());
                  if (couponError) setCouponError("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleApplyCoupon();
                  }
                }}
                placeholder="Ví dụ: TEECRAFT15"
              />
              <button type="button" onClick={() => handleApplyCoupon()}>
                Áp dụng
              </button>
            </div>

            <div className="tc-coupon-chips">
              {AVAILABLE_COUPONS.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  className={`tc-coupon-chip ${promo.valid && promo.code === c.code ? "active" : ""}`}
                  onClick={() => handleApplyCoupon(c.code)}
                >
                  {c.badge}
                </button>
              ))}
            </div>

            {couponError && <small className="tc-coupon-error">{couponError}</small>}

            {promo.valid && promo.discountAmount > 0 && (
              <div className="tc-coupon-applied">
                <span>
                  {promo.label} (-{formatPrice(promo.discountAmount)})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCouponInput("");
                    setCouponError("");
                    onApplyCoupon?.("");
                  }}
                >
                  Gỡ
                </button>
              </div>
            )}

            {promo.valid && promo.discountAmount > 0 && (
              <div>
                <span>Giảm giá ({promo.code})</span>
                <b style={{ color: "var(--color-success)" }}>
                  −{formatPrice(promo.discountAmount)}
                </b>
              </div>
            )}

            <div className="total">
              <span>Tổng cộng</span>
              <b>{formatPrice(finalTotal)}</b>
            </div>
            <button
              className="add-main"
              disabled={hasUnavailable || subtotal === 0}
              onClick={() => (onProceedCheckout ? onProceedCheckout() : setView("checkout"))}
            >
              Tiến hành thanh toán <Icon name="arrow" />
            </button>
            <small>
              {hasUnavailable
                ? "Cần xóa sản phẩm ngừng bán để tiếp tục."
                : "Miễn phí vận chuyển cho đơn từ 499.000 ₫."}
            </small>
          </aside>
        </div>
      )}
    </main>
  );
}
