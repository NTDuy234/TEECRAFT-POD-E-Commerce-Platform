import { useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { View } from "../../../app/navigation";
import type { StoreOrder } from "../../../domain/order";
import { formatPrice, products as baseProducts, type Product } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { Modal } from "../../../components/ui/Modal";
import { PaginationBar } from "../../../components/ui/PaginationBar";
import { ShopeeBuyerShell } from "../components/ShopeeBuyerShell";

const BUYER_TABS: Array<{ label: string; match: (status: string) => boolean }> = [
  { label: "Tất cả", match: () => true },
  { label: "Chờ thanh toán", match: (s) => s === "Chờ thanh toán" },
  {
    label: "Đang in ấn",
    match: (s) => ["Đã duyệt", "Đang in", "Đã đóng gói"].includes(s),
  },
  { label: "Đang giao", match: (s) => s === "Đang giao" },
  { label: "Hoàn thành", match: (s) => s === "Hoàn tất" },
  { label: "Đã hủy", match: (s) => s === "Đã hủy" },
  { label: "Trả hàng / Hoàn tiền", match: (s) => s === "Đã hoàn tiền" },
];

export function MyOrders({
  orders,
  catalogProducts = [],
  setOrders,
  setView,
  onCancelOrder,
  onRetryPayment,
  onTrackOrder,
  onReturnOrder,
  onOpenInvoice,
}: {
  orders: StoreOrder[];
  catalogProducts?: Product[];
  setOrders: Dispatch<SetStateAction<StoreOrder[]>>;
  setView: (v: View) => void;
  onCancelOrder?: (orderId: string, reason: string) => Promise<{ ok: boolean; pending?: boolean; message?: string }> | void;
  onRetryPayment?: (order: StoreOrder) => Promise<void> | void;
  onTrackOrder?: (order: StoreOrder) => void;
  onReturnOrder?: (order: StoreOrder) => void;
  onOpenInvoice?: (order: StoreOrder) => void;
}) {
  const [activeTab, setActiveTab] = useState<string>("Tất cả");
  const [query, setQuery] = useState("");
  const [ordersPage, setOrdersPage] = useState(1);
  const [cancelTarget, setCancelTarget] = useState<StoreOrder | null>(null);
  const [cancelReason, setCancelReason] = useState("Đổi ý / Muốn đặt mẫu thiết kế khác");
  const [cancelFeedback, setCancelFeedback] = useState<{
    orderId: string;
    ok: boolean;
    message: string;
  } | null>(null);

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    if (
      cancelTarget.canRevoke === false ||
      cancelTarget.status === "Đang in" ||
      cancelTarget.status === "Đã đóng gói"
    ) {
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

    const res = await onCancelOrder?.(cancelTarget.id, cancelReason);
    if (res && res.pending) {
      setCancelFeedback({
        orderId: cancelTarget.id,
        ok: true,
        message: "Đã gửi yêu cầu hủy đơn đến xưởng in — chờ xưởng xác nhận thu hồi.",
      });
      setCancelTarget(null);
      return;
    }
    if (res && res.ok === false) {
      setCancelFeedback({
        orderId: cancelTarget.id,
        ok: false,
        message: res.message || "Không thể hủy đơn lúc này do xưởng đang sản xuất.",
      });
      setCancelTarget(null);
      return;
    }

    const isUnpaidCod =
      cancelTarget.paymentMethod === "COD" && cancelTarget.paymentStatus !== "Success";
    setOrders((prev) =>
      prev.map((order) =>
        order.id === cancelTarget.id
          ? {
              ...order,
              status: "Đã hủy",
              payment: isUnpaidCod ? "Đã hủy (Chưa thu tiền)" : "Đã hoàn tiền",
              paymentStatus: isUnpaidCod ? "Failed" : "Refunded",
              canRevoke: false,
            }
          : order,
      ),
    );
    setCancelFeedback({
      orderId: cancelTarget.id,
      ok: true,
      message: isUnpaidCod
        ? `Đơn COD ${cancelTarget.id} đã thu hồi lệnh in và hủy thành công (không phát sinh hoàn tiền do chưa thu hộ).`
        : `Đơn ${cancelTarget.id} đã thu hồi lệnh in thành công, chuyển trạng thái Đã hủy và kích hoạt hoàn tiền tự động.`,
    });
    setCancelTarget(null);
  };

  const currentTab = BUYER_TABS.find((t) => t.label === activeTab) || BUYER_TABS[0];
  const filteredOrders = orders.filter((o) => {
    if (!currentTab.match(o.status)) return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      o.id.toLowerCase().includes(q) ||
      o.lines.some((line) => {
        const matchedProd = catalogProducts.find(
          (p) =>
            p.id === line.productId ||
            p.name.trim().toLowerCase() === line.name.trim().toLowerCase(),
        );
        return (
          line.name.toLowerCase().includes(q) ||
          (line.blankStyle || "").toLowerCase().includes(q) ||
          (matchedProd?.designer || "").toLowerCase().includes(q)
        );
      })
    );
  });

  return (
    <ShopeeBuyerShell activeView="my-orders" setView={setView}>
      <div className="tc-sh-tabs-bar" role="tablist" aria-label="Trạng thái đơn mua">
        {BUYER_TABS.map((tab) => {
          const count = orders.filter((o) => tab.match(o.status)).length;
          return (
            <button
              key={tab.label}
              type="button"
              className={activeTab === tab.label ? "active" : ""}
              onClick={() => {
                setActiveTab(tab.label);
                setOrdersPage(1);
              }}
            >
              {tab.label} {count > 0 ? `(${count})` : ""}
            </button>
          );
        })}
      </div>

      <div className="tc-sh-search-box">
        <Icon name="search" size={16} />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOrdersPage(1);
          }}
          placeholder="Bạn có thể tìm kiếm theo tên nghệ sĩ, mã đơn hàng hoặc tên sản phẩm"
        />
      </div>

      {cancelFeedback && (
        <div
          className={`tc-alert-banner ${cancelFeedback.ok ? "success" : "danger"}`}
          style={{ marginBottom: 12 }}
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

      <div className="tc-sh-order-list">
        {filteredOrders.length === 0 ? (
          <div className="tc-sh-empty-card">
            <Icon name="orders" size={40} />
            <b>Chưa có đơn hàng ở mục "{activeTab}"</b>
            <span>Hãy thử chuyển sang tab "Tất cả" hoặc tiếp tục khám phá mẫu áo mới.</span>
          </div>
        ) : (
          filteredOrders.slice((ordersPage - 1) * 6, ordersPage * 6).map((order) => {
            const isCanceled = order.status === "Đã hủy" || order.status === "Đã hoàn tiền";
            const canRequestCancel =
              !isCanceled &&
              order.status !== "Đang giao" &&
              order.status !== "Hoàn tất";

            return (
              <article className="tc-sh-order-card" key={order.id}>
                <div className="tc-sh-order-head">
                  <div className="tc-sh-shop-left">
                    <span className="tc-sh-mall-badge">TeeCraft</span>
                    <b>Đơn hàng {order.id}</b>
                    <button
                      type="button"
                      className="tc-sh-shop-btn"
                      onClick={() => setView("products")}
                    >
                      Mua thêm
                    </button>
                  </div>
                  <div className="tc-sh-status-right">
                    <span className="tc-sh-delivery-hint">
                      <Icon name="truck" size={14} />
                      {order.status === "Hoàn tất"
                        ? "Giao hàng thành công"
                        : order.status === "Đang in"
                          ? "Xưởng đang in — không thể hủy"
                          : `Thanh toán: ${order.payment}`}
                    </span>
                    <span className="tc-sh-status-sep">|</span>
                    <strong className="tc-sh-status-upper">{order.status.toUpperCase()}</strong>
                  </div>
                </div>

                <div className="tc-sh-order-body">
                  {order.lines.map((line) => (
                    <div
                      className="tc-sh-order-line"
                      key={`${line.productId}-${line.color}-${line.size}`}
                    >
                      <img src={line.image} alt={line.name} />
                      <div className="tc-sh-line-info">
                        <b>{line.name}</b>
                        <small>
                          Phân loại hàng: {line.color}, Size {line.size} -{" "}
                          {line.printSide || "Mặt trước"}
                        </small>
                        <span>x{line.quantity}</span>
                      </div>
                      <div className="tc-sh-line-price">
                        {formatPrice(line.unitPrice * line.quantity)}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="tc-sh-order-footer">
                  <div className="tc-sh-total-row">
                    <span>Thành tiền:</span>
                    <strong>{formatPrice(order.total)}</strong>
                  </div>

                  <div className="tc-sh-footer-actions">
                    <span className="tc-sh-date-note">
                      Đặt lúc {order.date} - {order.paymentMethod}
                    </span>
                    <div className="tc-sh-btn-group">
                      {order.status === "Chờ thanh toán" &&
                        order.paymentStatus !== "Timeout" &&
                        onRetryPayment && (
                          <button
                            type="button"
                            className="tc-sh-btn-primary"
                            onClick={() => onRetryPayment(order)}
                          >
                            Thanh toán ngay ({order.paymentMethod})
                          </button>
                        )}
                      <button
                        type="button"
                        className="tc-sh-btn-primary"
                        onClick={() =>
                          onTrackOrder ? onTrackOrder(order) : setView("tracking")
                        }
                      >
                        Theo dõi hành trình
                      </button>
                      {onOpenInvoice && (
                        <button
                          type="button"
                          className="tc-sh-btn-outline"
                          onClick={() => onOpenInvoice(order)}
                        >
                          Hóa đơn
                        </button>
                      )}
                      {order.status === "Hoàn tất" && (
                        <button
                          type="button"
                          className="tc-sh-btn-outline"
                          onClick={() =>
                            onReturnOrder ? onReturnOrder(order) : setView("returns")
                          }
                        >
                          Yêu cầu Đổi/Trả
                        </button>
                      )}
                      {order.revokeStatus === "PENDING" ? (
                        <span role="status">Đã yêu cầu hủy · Chờ xưởng xác nhận</span>
                      ) : order.revokeStatus === "REJECT" ? (
                        <span>Xưởng từ chối hủy vì đã bắt đầu in</span>
                      ) : canRequestCancel && (
                        <button
                          type="button"
                          className="tc-sh-btn-outline"
                          onClick={() => setCancelTarget(order)}
                        >
                          Hủy đơn hàng
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      <PaginationBar
        page={ordersPage}
        totalItems={filteredOrders.length}
        pageSize={6}
        onPageChange={setOrdersPage}
        itemLabel="đơn hàng"
      />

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
    </ShopeeBuyerShell>
  );
}
