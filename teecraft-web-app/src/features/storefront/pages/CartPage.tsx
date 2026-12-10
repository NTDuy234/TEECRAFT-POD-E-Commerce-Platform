import type { View } from "../../../app/navigation";
import type { CartSelectionItem } from "../../../domain/order";
import { formatPrice, products } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { EmptyState } from "../../../components/ui/EmptyState";

export function Cart({
  items,
  setItems,
  setView,
  demoMode = false,
}: {
  items: CartSelectionItem[];
  setItems: (v: CartSelectionItem[]) => void;
  setView: (v: View) => void;
  demoMode?: boolean;
}) {
  const enriched = items.map((entry) => ({
    entry,
    product: products.find((p) => p.id === entry.productId) || products[0],
  }));

  const hasUnavailable = enriched.some(
    ({ entry }) => !entry.isAvailable || entry.isTakenDown,
  );
  const subtotal = enriched
    .filter(({ entry }) => entry.isAvailable && !entry.isTakenDown)
    .reduce((sum, { entry, product }) => sum + product.price * entry.quantity, 0);
  const shippingFee = subtotal >= 499000 || subtotal === 0 ? 0 : 30000;

  const updateQty = (key: string, nextQty: number) => {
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
                      Màu: {entry.color} · Size: {entry.size} · {entry.printSide} ·{" "}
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
                  <strong>{formatPrice(product.price * entry.quantity)}</strong>
                  <button
                    className="remove"
                    onClick={() => setItems(items.filter((x) => x.key !== entry.key))}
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
              <input placeholder="Ví dụ: TEECRAFT15" />
              <button>Áp dụng</button>
            </div>
            <div className="total">
              <span>Tổng cộng</span>
              <b>{formatPrice(subtotal + shippingFee)}</b>
            </div>
            <button
              className="add-main"
              disabled={hasUnavailable || subtotal === 0}
              onClick={() => setView("checkout")}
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
