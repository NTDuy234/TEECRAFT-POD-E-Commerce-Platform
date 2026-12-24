import { useEffect } from "react";
import type { CartSelectionItem } from "../../domain/order";
import { formatPrice, products as baseProducts, type Product } from "../../data/products.mock";
import { Icon } from "../ui/Icon";

export function CartDrawer({
  open,
  items,
  catalogProducts = [],
  onClose,
  onUpdateQty,
  onRemoveLine,
  onViewCart,
  onCheckout,
}: {
  open: boolean;
  items: CartSelectionItem[];
  catalogProducts?: Product[];
  onClose: () => void;
  onUpdateQty: (key: string, qty: number) => void;
  onRemoveLine: (key: string) => void;
  onViewCart: () => void;
  onCheckout: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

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
    return { entry, product };
  });

  const subtotal = enriched
    .filter(({ entry }) => entry.isAvailable && !entry.isTakenDown)
    .reduce(
      (sum, { entry, product }) => sum + (entry.unitPrice ?? product.price) * entry.quantity,
      0,
    );
  const totalCount = items.reduce((s, i) => s + i.quantity, 0);
  const freeShipRemaining = Math.max(0, 499000 - subtotal);
  const freeShipPct = Math.min(100, Math.round((subtotal / 499000) * 100));

  return (
    <div className="tf-drawer-backdrop" onClick={onClose} role="presentation">
      <aside
        className="tf-cart-drawer"
        aria-label="Giỏ hàng nhanh"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="tf-cart-drawer-head">
          <div>
            <b>GIỎ HÀNG CỦA BẠN ({totalCount})</b>
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng giỏ hàng">
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="tf-cart-freeship-bar">
          {freeShipRemaining > 0 ? (
            <span>
              Mua thêm <b>{formatPrice(freeShipRemaining)}</b> để được <b>Miễn phí vận chuyển</b>
            </span>
          ) : (
            <span>
              <b>Chúc mừng!</b> Đơn hàng của bạn được <b>Miễn phí vận chuyển toàn quốc</b>
            </span>
          )}
          <div className="tf-cart-freeship-track">
            <i style={{ width: `${freeShipPct}%` }} />
          </div>
        </div>

        <div className="tf-cart-drawer-body">
          {enriched.length === 0 ? (
            <div className="tf-drawer-empty">
              <p>Giỏ hàng của bạn đang trống.</p>
              <button type="button" className="primary dark" onClick={onClose}>
                Tiếp tục chọn mẫu
              </button>
            </div>
          ) : (
            enriched.map(({ entry, product }) => {
              const unit = entry.unitPrice ?? product.price;
              return (
                <div key={entry.key} className="tf-drawer-item">
                  <img src={product.image} alt={product.name} />
                  <div className="tf-drawer-item-info">
                    <b>{product.name}</b>
                    <small>
                      {entry.blankStyle || "Áo thun Cổ tròn"} - {entry.color} - Size {entry.size}
                    </small>
                    <div className="tf-drawer-item-bottom">
                      <div className="tf-drawer-qty">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(entry.key, Math.max(1, entry.quantity - 1))}
                          aria-label="Giảm số lượng"
                        >
                          −
                        </button>
                        <span>{entry.quantity}</span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(entry.key, Math.min(99, entry.quantity + 1))}
                          aria-label="Tăng số lượng"
                        >
                          +
                        </button>
                      </div>
                      <strong>{formatPrice(unit * entry.quantity)}</strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="tf-drawer-remove"
                    onClick={() => onRemoveLine(entry.key)}
                    aria-label="Xóa sản phẩm"
                    title="Xóa"
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {enriched.length > 0 && (
          <div className="tf-cart-drawer-foot">
            <div className="tf-drawer-subtotal">
              <span>Tạm tính ({totalCount} sản phẩm)</span>
              <strong>{formatPrice(subtotal)}</strong>
            </div>
            <small>Mã giảm giá và phí vận chuyển được tính ở bước thanh toán.</small>
            <div className="tf-drawer-actions">
              <button type="button" className="tf-drawer-btn-continue" onClick={onClose}>
                Tiếp tục mua
              </button>
              <button type="button" className="tf-drawer-btn-checkout" onClick={onCheckout}>
                Thanh toán ngay →
              </button>
            </div>
            <button type="button" className="tf-drawer-viewcart" onClick={onViewCart}>
              Xem chi tiết giỏ hàng
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
