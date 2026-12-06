import type { Dispatch, SetStateAction } from "react";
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
  setView,
  demoMode = false,
}: {
  order: StoreOrder;
  setOrder: Dispatch<SetStateAction<StoreOrder | null>>;
  setOrders: Dispatch<SetStateAction<StoreOrder[]>>;
  clearCart: () => void;
  setView: (view: View) => void;
  demoMode?: boolean;
}) {
  const outcome = order.paymentStatus || "Success";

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
    if (nextOutcome === "Success") clearCart();
  };

  return (
    <main className="confirmation-page">
      <div
        className={`success-icon ${
          outcome === "Failed" ? "tc-icon-danger" : outcome === "Timeout" ? "tc-icon-warn" : ""
        }`}
      >
        <Icon name={outcome === "Success" ? "check" : outcome === "Failed" ? "close" : "clock"} size={34} />
      </div>

      <p className="page-kicker">
        {outcome === "Success"
          ? "Thanh toán thành công · Đơn tự động duyệt"
          : outcome === "Failed"
            ? "Thanh toán thất bại"
            : "Giao dịch đang chờ đối soát"}
      </p>

      <h1>
        {outcome === "Success"
          ? "Cảm ơn bạn đã đặt hàng tại TeeCraft."
          : outcome === "Failed"
            ? "Giao dịch chưa thể hoàn tất."
            : "Đang đối soát giao dịch với cổng thanh toán."}
      </h1>

      <p className="confirmation-note">
        {outcome === "Success"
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
            {order.status} · Thanh toán: {order.payment} ({order.paymentMethod})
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

      <div className="confirmation-actions">
        {outcome === "Success" && (
          <>
            <button className="primary dark" onClick={() => setView("my-orders")}>
              Xem Đơn của tôi
            </button>
            <button className="outline" onClick={() => setView("tracking")}>
              Tra cứu tiến độ OTP
            </button>
          </>
        )}
        {outcome === "Failed" && (
          <>
            <button className="add-main" onClick={() => updateOrderPayment("Success")}>
              Thanh toán lại đơn {order.id}
            </button>
            <button className="outline" onClick={() => setView("cart")}>
              Quay lại giỏ hàng
            </button>
          </>
        )}
        {outcome === "Timeout" && (
          <>
            <button className="add-main" disabled>
              Thanh toán lại (Đang khóa đối soát)
            </button>
            <button className="primary dark" onClick={() => updateOrderPayment("Success")}>
              Kiểm tra kết quả đối soát
            </button>
          </>
        )}
      </div>
    </main>
  );
}
