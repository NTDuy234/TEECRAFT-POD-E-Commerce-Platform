import { useState, type Dispatch, type SetStateAction } from "react";
import type { View } from "../../../app/navigation";
import type { StoreOrder } from "../../../domain/order";
import { formatPrice } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";

export function Confirmation({
  order,
  setOrder,
  setOrders,
  clearCart,
  onOrderSuccess,
  onRetryPayment,
  onRefreshOrder,
  onOpenInvoice,
  setView,
  demoMode = false,
}: {
  order: StoreOrder;
  setOrder: Dispatch<SetStateAction<StoreOrder | null>>;
  setOrders: Dispatch<SetStateAction<StoreOrder[]>>;
  clearCart: () => void;
  onOrderSuccess?: (order: StoreOrder) => void;
  onRetryPayment?: (order: StoreOrder) => Promise<void> | void;
  onRefreshOrder?: () => Promise<StoreOrder | null>;
  onOpenInvoice?: () => void;
  setView: (view: View) => void;
  demoMode?: boolean;
}) {
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const outcome = order.paymentStatus || "Success";
  const isCodConfirmed = order.paymentMethod === "COD" && outcome === "Pending";
  const isConfirmed = outcome === "Success" || isCodConfirmed;

  const updateOrderPayment = (nextOutcome: "Success" | "Failed" | "Timeout") => {
    const updated: StoreOrder = {
      ...order,
      paymentStatus: nextOutcome,
      payment:
        nextOutcome === "Success"
          ? "Thành công"
          : nextOutcome === "Failed"
            ? "Thất bại"
            : "Chờ đối soát",
      status: nextOutcome === "Success" ? "Đã duyệt" : "Chờ thanh toán",
    };
    setOrder(updated);
    setOrders((prev) => prev.map((item) => (item.id === order.id ? updated : item)));
    if (nextOutcome === "Success") {
      clearCart();
      onOrderSuccess?.(updated);
    }
  };

  const handleCheckReconcile = async () => {
    setStatusNote("");
    if (onRefreshOrder) {
      setCheckingStatus(true);
      try {
        const latest = await onRefreshOrder();
        if (latest?.paymentStatus === "Success") {
          setOrder(latest);
          clearCart();
          onOrderSuccess?.(latest);
          return;
        }
        if (latest?.paymentStatus === "Failed") {
          setOrder(latest);
          return;
        }
        setStatusNote("Cổng thanh toán vẫn đang đối soát giao dịch. Vui lòng thử lại sau ít phút.");
      } finally {
        setCheckingStatus(false);
      }
      return;
    }
    if (demoMode) {
      updateOrderPayment("Success");
    }
  };

  const totalQty = order.lines.reduce((s, l) => s + l.quantity, 0);

  return (
    <main className="tf-thankyou-page">
      <div className="tf-checkout-layout">
        <div className="tf-checkout-main">
          <div className="tf-thankyou-head">
            <div
              className={`success-icon ${
                !isConfirmed && outcome === "Failed"
                  ? "tc-icon-danger"
                  : !isConfirmed && outcome === "Timeout"
                    ? "tc-icon-warn"
                    : ""
              }`}
              style={{ margin: 0, flexShrink: 0 }}
            >
              <Icon name={isConfirmed ? "check" : outcome === "Failed" ? "close" : "clock"} size={28} />
            </div>
            <div>
              <span className="tf-thankyou-code">Đơn hàng {order.id}</span>
              <h1>
                {isConfirmed
                  ? `Cảm ơn ${order.customer}!`
                  : outcome === "Failed"
                    ? "Giao dịch chưa thể hoàn tất."
                    : "Đang đối soát giao dịch."}
              </h1>
            </div>
          </div>

          <div className="tf-thankyou-status-card">
            <b>
              {isCodConfirmed
                ? "Đơn hàng COD đã được xác nhận"
                : outcome === "Success"
                  ? "Đơn hàng đã thanh toán & duyệt in"
                  : outcome === "Failed"
                    ? "Thanh toán chưa thành công"
                    : "Đang chờ cổng thanh toán xác nhận"}
            </b>
            <p>
              {isCodConfirmed
                ? `Đơn hàng đã tự động duyệt và chuyển xưởng sản xuất. Vui lòng chuẩn bị ${formatPrice(order.total)} thanh toán khi nhận hàng.`
                : outcome === "Success"
                  ? "Đơn hàng của bạn đã được xác nhận và đang chuẩn bị chuyển sang xưởng in đối tác."
                  : outcome === "Failed"
                    ? "Giao dịch chưa hoàn tất. Bạn có thể bấm Thanh toán lại ngay trên mã đơn này."
                    : "Hệ thống đang chờ phản hồi từ cổng thanh toán để tránh ghi nhận trùng."}
            </p>
          </div>

          <div className="tf-thankyou-info-box">
            <h2>Thông tin đơn hàng</h2>
            <div className="tf-thankyou-info-grid">
              <div>
                <small>Thông tin liên hệ</small>
                <b>{order.customer}</b>
                <span>
                  {order.phone} - {order.email}
                </span>
              </div>
              <div>
                <small>Phương thức thanh toán</small>
                <b>{order.paymentMethod}</b>
                <span>Trạng thái: {order.payment}</span>
              </div>
              <div>
                <small>Địa chỉ giao hàng</small>
                <b>{order.shippingMethod}</b>
                <span>{order.address}</span>
              </div>
              <div>
                <small>Trạng thái xử lý</small>
                <b>{order.status}</b>
                <span>Cập nhật tự động theo tiến độ xưởng</span>
              </div>
            </div>
          </div>

          {statusNote && (
            <div className="tc-alert-banner info" style={{ marginTop: 14 }}>
              <Icon name="clock" size={16} />
              <span>{statusNote}</span>
            </div>
          )}

          <div className="confirmation-actions" style={{ justifyContent: "flex-start", marginTop: 22 }}>
            {isConfirmed && (
              <>
                <button className="primary dark" onClick={() => setView("my-orders")}>
                  Xem Đơn của tôi
                </button>
                <button className="outline" onClick={() => setView("tracking")}>
                  Xem hành trình đơn
                </button>
                {onOpenInvoice && (
                  <button className="outline" onClick={onOpenInvoice}>
                    Xem &amp; In hóa đơn
                  </button>
                )}
                <button className="outline" onClick={() => setView("products")}>
                  Tiếp tục mua sắm
                </button>
              </>
            )}
            {!isConfirmed && (outcome === "Failed" || outcome === "Pending") && (
              <>
                <button
                  className="add-main"
                  onClick={() => (onRetryPayment ? onRetryPayment(order) : updateOrderPayment("Success"))}
                >
                  Thanh toán lại đơn {order.id} ({order.paymentMethod})
                </button>
                <button className="outline" onClick={() => setView("my-orders")}>
                  Xem Đơn của tôi
                </button>
              </>
            )}
            {outcome === "Timeout" && (
              <>
                <button
                  className="primary dark"
                  disabled={checkingStatus}
                  onClick={handleCheckReconcile}
                >
                  {checkingStatus ? "Đang kiểm tra..." : "Kiểm tra kết quả đối soát"}
                </button>
                <button className="outline" onClick={() => setView("my-orders")}>
                  Xem Đơn của tôi
                </button>
              </>
            )}
          </div>
        </div>

        <aside className="tf-summary-panel">
          <h2>Tóm tắt đơn hàng ({totalQty})</h2>
          <div className="tf-summary-items">
            {order.lines.map((line) => (
              <div className="tf-summary-line" key={`${line.productId}-${line.color}-${line.size}`}>
                <div className="tf-thumb-badge">
                  <img src={line.image} alt={line.name} />
                  <i>{line.quantity}</i>
                </div>
                <div className="tf-summary-line-meta">
                  <b>{line.name}</b>
                  <small>
                    {line.blankStyle || "Áo thun Cổ tròn"} - {line.color} - Size {line.size}
                  </small>
                </div>
                <strong>{formatPrice(line.unitPrice * line.quantity)}</strong>
              </div>
            ))}
          </div>
          <div className="tf-summary-rows">
            {(() => {
              const linesSubtotal = order.lines.reduce(
                (s, l) => s + l.unitPrice * l.quantity,
                0,
              );
              const shippingFee = order.shippingMethod.toLowerCase().includes("nhanh")
                ? 45000
                : linesSubtotal >= 500000
                  ? 0
                  : 30000;
              const discountAmount = Math.max(0, linesSubtotal + shippingFee - order.total);
              return (
                <>
                  <div>
                    <span>Tạm tính</span>
                    <b>{formatPrice(linesSubtotal || order.total)}</b>
                  </div>
                  <div>
                    <span>Phí vận chuyển</span>
                    <b>{shippingFee === 0 ? "Miễn phí" : formatPrice(shippingFee)}</b>
                  </div>
                  {discountAmount > 0 && (
                    <div style={{ color: "var(--color-success)" }}>
                      <span>Ưu đãi giảm giá</span>
                      <b>−{formatPrice(discountAmount)}</b>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
          <div className="tf-summary-total">
            <span>Tổng thanh toán</span>
            <strong>{formatPrice(order.total)}</strong>
          </div>
        </aside>
      </div>
    </main>
  );
}
