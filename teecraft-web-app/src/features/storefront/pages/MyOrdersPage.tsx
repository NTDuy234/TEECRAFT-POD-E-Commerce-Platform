import { useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { View } from "../../../app/navigation";
import type { StoreOrder } from "../../../domain/order";
import { formatPrice } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { Modal } from "../../../components/ui/Modal";

const ORDER_STEPS = ["Đã duyệt", "Đang in", "Đã đóng gói", "Đang giao", "Hoàn tất"] as const;

const BUYER_TABS: Array<{ label: string; match: (status: string) => boolean }> = [
  { label: "Tất cả", match: () => true },
  { label: "Chờ thanh toán", match: (s) => s === "Chờ thanh toán" },
  {
    label: "Đang in ấn",
    match: (s) => ["Đã duyệt", "Chờ sản xuất", "Đang in", "Đã đóng gói"].includes(s),
  },
  { label: "Đang giao", match: (s) => s === "Đang giao" },
  { label: "Hoàn tất", match: (s) => s === "Hoàn tất" },
  { label: "Đã hủy", match: (s) => s === "Đã hủy" },
];

export function MyOrders({
  orders,
  setOrders,
  setView,
}: {
  orders: StoreOrder[];
  setOrders: Dispatch<SetStateAction<StoreOrder[]>>;
  setView: (v: View) => void;
}) {
  const [activeTab, setActiveTab] = useState<string>("Tất cả");
  const [cancelTarget, setCancelTarget] = useState<StoreOrder | null>(null);
  const [cancelReason, setCancelReason] = useState("Đổi ý / Muốn đặt mẫu thiết kế khác");
  const [cancelFeedback, setCancelFeedback] = useState<{
    orderId: string;
    ok: boolean;
    message: string;
  } | null>(null);

  const badgeTone = (status: string) => {
    if (status === "Hoàn tất" || status === "Đã duyệt" || status === "Đã đóng gói") return "status-ok";
    if (status === "Đã hủy" || status === "Từ chối") return "status-fail";
    if (status === "Chờ thanh toán" || status === "Đang in" || status === "Đang giao")
      return "status-warn";
    return "status-neutral";
  };

  const handleConfirmCancel = () => {
    if (!cancelTarget) return;
    if (cancelTarget.canRevoke === false || cancelTarget.status === "Đang in" || cancelTarget.status === "Đã đóng gói") {
      setCancelFeedback({
        orderId: cancelTarget.id,
        ok: false,
        message:
          cancelTarget.revokeBlockedReason ||
          "Không thể hủy đơn do xưởng đã đưa lên chuyền in. Đơn hàng tiếp tục được sản xuất.",
      });
      setCancelTarget(null);
      return;
    }

    setOrders((prev) =>
      prev.map((order) =>
        order.id === cancelTarget.id
          ? {
              ...order,
              status: "Đã hủy",
              payment: "Đã hoàn tiền",
              paymentStatus: "Refunded",
              canRevoke: false,
            }
          : order,
      ),
    );
    setCancelFeedback({
      orderId: cancelTarget.id,
      ok: true,
      message: `Đơn ${cancelTarget.id} đã thu hồi lệnh in thành công, chuyển trạng thái Đã hủy và kích hoạt hoàn tiền tự động.`,
    });
    setCancelTarget(null);
  };

  return (
    <main className="service-page">
      <div className="service-intro">
        <p className="page-kicker">Khách hàng</p>
        <h1>Đơn hàng của tôi</h1>
        <span>
          Theo dõi tiến độ từ lúc thanh toán đến khi giao hàng. Hỗ trợ hủy đơn trước khi xưởng bắt
          đầu in.
        </span>
      </div>

      {(() => {
        const currentTab = BUYER_TABS.find((t) => t.label === activeTab) || BUYER_TABS[0];
        const filteredOrders = orders.filter((o) => currentTab.match(o.status));
        return (
          <>
            <div className="tc-shopee-tabs" style={{ maxWidth: "1040px", margin: "0 auto 20px" }}>
              {BUYER_TABS.map((tab) => {
                const count = orders.filter((o) => tab.match(o.status)).length;
                return (
                  <button
                    key={tab.label}
                    type="button"
                    className={activeTab === tab.label ? "active" : ""}
                    onClick={() => setActiveTab(tab.label)}
                  >
                    <span>{tab.label}</span>
                    <em className="tc-tab-count">{count}</em>
                  </button>
                );
              })}
            </div>

            {cancelFeedback && (
              <div
                className={`tc-alert-banner ${cancelFeedback.ok ? "success" : "danger"}`}
                style={{ maxWidth: "1040px", margin: "0 auto 20px" }}
              >
                <Icon name={cancelFeedback.ok ? "check" : "alert"} size={18} />
                <div>
                  <b>
                    {cancelFeedback.ok
                      ? `Hủy đơn ${cancelFeedback.orderId} thành công`
                      : `Không thể hủy đơn ${cancelFeedback.orderId}`}
                  </b>
                  <p>{cancelFeedback.message}</p>
                </div>
              </div>
            )}

            <div className="tc-my-orders-list">
              {filteredOrders.length === 0 ? (
                <div className="admin-surface" style={{ padding: "36px 24px", textAlign: "center" }}>
                  <b style={{ display: "block", marginBottom: "6px" }}>
                    Chưa có đơn hàng ở trạng thái "{activeTab}"
                  </b>
                  <span style={{ color: "var(--color-text-secondary)", fontSize: "14px" }}>
                    Bạn có thể chuyển sang tab "Tất cả" hoặc tiếp tục khám phá các mẫu áo mới.
                  </span>
                </div>
              ) : (
                filteredOrders.map((order) => {
          const stepIdx = ORDER_STEPS.indexOf(order.status as (typeof ORDER_STEPS)[number]);
          const isCanceled = order.status === "Đã hủy";
          const canRequestCancel =
            !isCanceled && order.status !== "Đang giao" && order.status !== "Hoàn tất";

          return (
            <article className="admin-surface tc-order-card" key={order.id}>
              <div className="tc-order-card-head">
                <div>
                  <b>{order.id}</b>
                  <small>
                    Đặt lúc {order.date} · {order.paymentMethod} ({order.payment})
                  </small>
                </div>
                <div className="tc-order-head-right">
                  <i className={`tc-status-badge ${badgeTone(order.status)}`}>{order.status}</i>
                  <strong>{formatPrice(order.total)}</strong>
                </div>
              </div>

              <div className="tc-order-lines">
                {order.lines.map((line) => (
                  <div className="tc-order-line" key={`${line.productId}-${line.color}-${line.size}`}>
                    <img src={line.image} alt={line.name} />
                    <div>
                      <b>{line.name}</b>
                      <small>
                        {line.color} · Size {line.size} · {line.printSide || "Mặt trước"} · SL{" "}
                        {line.quantity}
                      </small>
                    </div>
                    <span>{formatPrice(line.unitPrice * line.quantity)}</span>
                  </div>
                ))}
              </div>

              {!isCanceled && (
                <div className="tc-order-progress">
                  {ORDER_STEPS.map((st, idx) => (
                    <div key={st} className={idx <= stepIdx ? "done" : ""}>
                      <i>{idx <= stepIdx ? "✓" : idx + 1}</i>
                      <span>{st}</span>
                    </div>
                  ))}
                </div>
              )}

              {order.status === "Đang in" && (
                <div className="tc-alert-banner warning" style={{ marginTop: "12px" }}>
                  <Icon name="alert" size={16} />
                  <span>
                    Đơn hàng đang được in tại xưởng — không thể hủy đơn lúc này.
                  </span>
                </div>
              )}

              <div className="tc-order-card-actions">
                <button className="outline" onClick={() => setView("tracking")}>
                  Tra cứu Timeline OTP
                </button>
                {order.status === "Hoàn tất" && (
                  <button className="primary dark" onClick={() => setView("returns")}>
                    Yêu cầu Đổi/Trả (7 ngày)
                  </button>
                )}
                {canRequestCancel && (
                  <button
                    className={order.canRevoke ? "reject-button" : "outline"}
                    onClick={() => setCancelTarget(order)}
                  >
                    {order.canRevoke
                      ? "Yêu cầu hủy đơn"
                      : "Thử hủy đơn (Xưởng đang in)"}
                  </button>
                )}
              </div>
            </article>
          );
        })
              )}
            </div>
          </>
        );
      })()}

      <Modal open={Boolean(cancelTarget)} onClose={() => setCancelTarget(null)}>
        <p className="page-kicker">Xác nhận thu hồi đơn trước khi in</p>
        <h2>Yêu cầu hủy đơn {cancelTarget?.id}</h2>
        <p style={{ color: "var(--color-text-secondary)", marginTop: "6px", lineHeight: 1.55 }}>
          Hệ thống sẽ kiểm tra tiến độ thực tế tại xưởng in đối tác. Nếu áo chưa lên chuyền in, đơn
          sẽ được thu hồi và hoàn tiền; nếu xưởng đã bắt đầu in, yêu cầu hủy sẽ bị từ chối.
        </p>
        <label className="reject-input" style={{ marginTop: "14px" }}>
          Lý do yêu cầu hủy
          <select value={cancelReason} onChange={(e) => setCancelReason(e.target.value)}>
            <option>Đổi ý / Muốn đặt mẫu thiết kế khác</option>
            <option>Nhập nhầm địa chỉ hoặc số lượng</option>
            <option>Muốn thay đổi size / màu phôi áo</option>
          </select>
        </label>
        <div className="review-dialog-actions" style={{ marginTop: "16px" }}>
          <button className="outline" onClick={() => setCancelTarget(null)}>
            Giữ lại đơn hàng
          </button>
          <button className="reject-button" onClick={handleConfirmCancel}>
            Xác nhận gửi yêu cầu hủy
          </button>
        </div>
      </Modal>
    </main>
  );
}
