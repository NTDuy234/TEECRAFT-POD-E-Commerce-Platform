import { useState, type Dispatch, type SetStateAction } from "react";
import type { View } from "../../../app/navigation";
import type { StoreOrder } from "../../../domain/order";
import { formatPrice } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { ProductLine } from "../../../components/commerce/ProductLine";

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

  return (
    <main className="confirmation-page">
      <div
        className={`success-icon ${
          !isConfirmed && outcome === "Failed"
            ? "tc-icon-danger"
            : !isConfirmed && outcome === "Timeout"
              ? "tc-icon-warn"
              : ""
        }`}
      >
        <Icon name={isConfirmed ? "check" : outcome === "Failed" ? "close" : "clock"} size={34} />
      </div>

      <p className="page-kicker">
        {isCodConfirmed
          ? "Đặt hàng COD thành công · Đơn tự động duyệt"
          : outcome === "Success"
            ? "Thanh toán thành công · Đơn tự động duyệt"
            : outcome === "Failed"
              ? "Thanh toán thất bại"
              : "Giao dịch đang chờ đối soát"}
      </p>

      <h1>
        {isConfirmed
          ? "Cảm ơn bạn đã đặt hàng tại TeeCraft."
          : outcome === "Failed"
            ? "Giao dịch chưa thể hoàn tất."
            : "Đang đối soát giao dịch với cổng thanh toán."}
      </h1>

      <p className="confirmation-note">
        {isCodConfirmed
          ? `Đơn hàng COD đã tự động chuyển trạng thái Đã duyệt và chuẩn bị đồng bộ sang xưởng in. Quý khách vui lòng chuẩn bị ${formatPrice(order.total)} thanh toán tiền mặt khi nhận hàng.`
          : outcome === "Success"
            ? "Đơn hàng đã tự động chuyển trạng thái Đã duyệt và chuẩn bị đồng bộ sang xưởng in đối tác."
            : outcome === "Failed"
              ? "Cổng thanh toán báo giao dịch không thành công. Bạn có thể bấm Thanh toán lại trên cùng mã đơn này."
              : "Giao dịch đang chờ phản hồi xác nhận từ cổng thanh toán. Hệ thống tạm khóa tạo giao dịch mới để tránh trừ tiền trùng."}
      </p>

      {demoMode && (
        <div className="tc-payment-state-switcher">
          <span>Xem nhanh 3 trạng thái kết quả thanh toán:</span>
          <div>
            <button
              className={outcome === "Success" ? "active" : ""}
              onClick={() => updateOrderPayment("Success")}
            >
              Thành công
            </button>
            <button
              className={outcome === "Failed" ? "active" : ""}
              onClick={() => updateOrderPayment("Failed")}
            >
              Thất bại
            </button>
            <button
              className={outcome === "Timeout" ? "active" : ""}
              onClick={() => updateOrderPayment("Timeout")}
            >
              Hết thời gian chờ
            </button>
          </div>
        </div>
      )}

      <div className="confirmation-card">
        <div className="order-code">
          <span>Mã đơn hàng</span>
          <b>{order.id}</b>
          <i>
            {order.status} · Thanh toán: {order.payment}
            {order.payment.includes(order.paymentMethod) ? "" : ` (${order.paymentMethod})`}
          </i>
        </div>
        <div className="confirmation-products">
          {order.lines.map((line) => (
            <ProductLine line={line} key={`${line.productId}-${line.color}-${line.size}`} />
          ))}
        </div>
        <div className="confirmation-delivery">
          <span>
            <small>Người nhận</small>
            <b>{order.customer}</b>
            <i>
              {order.phone} · {order.email}
            </i>
          </span>
          <span>
            <small>Giao đến</small>
            <b>{order.shippingMethod}</b>
            <i>{order.address}</i>
          </span>
        </div>
        <div className="confirmation-total">
          <span>Tổng thanh toán</span>
          <b>{formatPrice(order.total)}</b>
        </div>
      </div>

      {statusNote && (
        <div className="tc-alert-banner info" style={{ marginTop: 14 }}>
          <Icon name="clock" size={16} />
          <span>{statusNote}</span>
        </div>
      )}

      <div className="confirmation-actions">
        {isConfirmed && (
          <>
            <button className="primary dark" onClick={() => setView("my-orders")}>
              Xem Đơn của tôi
            </button>
            <button className="outline" onClick={() => setView("tracking")}>
              Tra cứu tiến độ OTP
            </button>
            {onOpenInvoice && (
              <button className="outline" onClick={onOpenInvoice}>
                Xem & In hóa đơn
              </button>
            )}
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
            <button className="add-main" disabled>
              Thanh toán lại (Đang khóa đối soát)
            </button>
            <button
              className="primary dark"
              disabled={checkingStatus}
              onClick={handleCheckReconcile}
            >
              {checkingStatus ? "Đang kiểm tra..." : "Kiểm tra kết quả đối soát"}
            </button>
          </>
        )}
      </div>
    </main>
  );
}
