import { useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import {
  SHIPMENT_STATUSES,
  type FaultParty,
  type ShipmentRecord,
  type ShipmentStatus,
} from "../../../domain/finance";
import { formatPrice } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";

function shipmentBadgeClass(status: ShipmentStatus) {
  switch (status) {
    case "Giao thành công":
      return "packed";
    case "Giao thất bại":
      return "failedfinal";
    case "Đang vận chuyển":
    case "Đã lấy hàng":
      return "sending";
    default:
      return "pending";
  }
}

export function P4ShipmentsPanel({
  shipments,
  setShipments,
}: {
  shipments: ShipmentRecord[];
  setShipments: Dispatch<SetStateAction<ShipmentRecord[]>>;
}) {
  const [statusFilter, setStatusFilter] = useState<"Tất cả" | ShipmentStatus>("Tất cả");
  const [selectedId, setSelectedId] = useState<string>("SHP-1837");

  const fail3List = shipments.filter((s) => s.failedAttempts >= 3 || s.status === "Giao thất bại");
  const insuredCount = shipments.filter((s) => s.insuredValue > 0).length;
  const filtered =
    statusFilter === "Tất cả" ? shipments : shipments.filter((s) => s.status === statusFilter);
  const current = shipments.find((s) => s.id === selectedId) || filtered[0] || shipments[0];

  const handleResolveFail3 = (shipId: string, party: FaultParty, action: "RESHIP" | "CLAIM") => {
    setShipments((prev) =>
      prev.map((s) => {
        if (s.id !== shipId) return s;
        if (action === "RESHIP") {
          return {
            ...s,
            faultParty: party,
            failedAttempts: 0,
            status: "Đang vận chuyển",
            lastEventAt: "06/12/2026 15:10",
            lastNote:
              party === "CUSTOMER"
                ? `Khách đã thanh toán phí gửi lại (${formatPrice(s.reshipFee || 35000)}) — Xuất kho lưu hoàn trả gửi lại lần 2.`
                : "Đơn vị vận chuyển nhận lỗi — Giao lại miễn phí cho khách.",
          };
        }
        return {
          ...s,
          faultParty: party,
          lastEventAt: "06/12/2026 15:10",
          lastNote: `Đã lập hồ sơ yêu cầu vận chuyển bồi thường (${formatPrice(s.insuredValue || s.shippingFee * 4)}) & chuyển sang Đổi trả/Hoàn tiền.`,
        };
      }),
    );
  };

  return (
    <div className="p3-panel">
      <div className="dash-head admin-page-head">
        <div>
          <p>Hậu cần & Vận chuyển</p>
          <h1>Quản lý Vận chuyển & Giao hàng</h1>
          <span>
            Theo dõi hành trình giao nhận, tự động khai giá bảo hiểm đơn giá trị cao và xử lý đơn giao thất bại 3 lần.
          </span>
        </div>
      </div>

      {fail3List.length > 0 && (
        <div className="p3-alerts-grid">
          {fail3List.map((s) => (
            <button
              key={s.id}
              className="p3-alert-card"
              onClick={() => setSelectedId(s.id)}
            >
              <div className="p3-alert-icon">
                <Icon name="alert" size={18} />
              </div>
              <div>
                <b>Cảnh báo: {s.orderId} giao thất bại 3/3 lần ({s.trackingNumber})</b>
                <small>
                  Lưu kho hoàn trả tối đa {s.rtsDaysLeft || 30} ngày · Bấm để chọn gửi lại (khách chịu phí) hoặc yêu cầu vận chuyển bồi thường.
                </small>
              </div>
            </button>
          ))}
        </div>
      )}

      <div className="metric-grid" style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
        <div>
          <span>Tổng vận đơn theo dõi</span>
          <b>{String(shipments.length).padStart(2, "0")}</b>
          <small>Cập nhật tự động từ đơn vị giao vận</small>
        </div>
        <div>
          <span>Đã bật khai giá bảo hiểm</span>
          <b>{String(insuredCount).padStart(2, "0")}</b>
          <small>Đơn vượt 4× mức cước vận chuyển</small>
        </div>
        <div className="accent">
          <span>Giao thất bại 3 lần</span>
          <b>{String(fail3List.length).padStart(2, "0")}</b>
          <small>Cần xác định bên chịu trách nhiệm</small>
        </div>
        <div>
          <span>Giao thành công</span>
          <b>{String(shipments.filter((s) => s.status === "Giao thành công").length).padStart(2, "0")}</b>
          <small>Bắt đầu tính thời hạn giữ tiền 7 ngày</small>
        </div>
      </div>

      <div className="p3-subtabs">
        {(["Tất cả", ...SHIPMENT_STATUSES] as const).map((st) => (
          <button
            key={st}
            className={statusFilter === st ? "active" : ""}
            onClick={() => setStatusFilter(st)}
          >
            {st}{" "}
            <span className="p3-count-pill">
              {st === "Tất cả"
                ? shipments.length
                : shipments.filter((s) => s.status === st).length}
            </span>
          </button>
        ))}
      </div>

      <div className="approval-layout">
        <section className="admin-surface admin-data-section" style={{ margin: 0 }}>
          <div className="admin-section-head">
            <div>
              <p>Danh sách vận đơn</p>
              <h2>{filtered.length} vận đơn</h2>
            </div>
          </div>
          <div className="admin-table-wrap">
            <div
              className="admin-order-row admin-table-head"
              style={{ gridTemplateColumns: "120px 1fr 125px 110px 95px 135px" }}
            >
              <span>Mã đơn</span>
              <span>Khách hàng & Mã vận đơn</span>
              <span>Đơn vị giao</span>
              <span>Khai giá</span>
              <span>Thất bại</span>
              <span>Trạng thái</span>
            </div>
            {filtered.map((s) => (
              <div
                key={s.id}
                className="admin-order-row"
                onClick={() => setSelectedId(s.id)}
                style={{
                  gridTemplateColumns: "120px 1fr 125px 110px 95px 135px",
                  cursor: "pointer",
                  background: current?.id === s.id ? "var(--brand-primary-soft)" : undefined,
                }}
              >
                <b>{s.orderId}</b>
                <span>
                  <b>{s.customerName}</b>
                  <small className="p3-mono" style={{ display: "block", color: "var(--color-text-secondary)" }}>
                    {s.trackingNumber}
                  </small>
                </span>
                <span>{s.carrierCode === "MOCK_3PL" ? "Tiêu chuẩn" : s.carrierCode}</span>
                <span>
                  {s.insuredValue > 0 ? (
                    <i className="p3-badge info">{formatPrice(s.insuredValue)}</i>
                  ) : (
                    <small style={{ color: "var(--color-text-tertiary)" }}>Mức chuẩn</small>
                  )}
                </span>
                <span>
                  <i className={`p3-badge ${s.failedAttempts >= 3 ? "failedfinal" : s.failedAttempts > 0 ? "warning" : "neutral"}`}>
                    {s.failedAttempts}/3
                  </i>
                </span>
                <i className={`p3-badge ${shipmentBadgeClass(s.status)}`}>{s.status}</i>
              </div>
            ))}
          </div>
        </section>

        {current && (
          <section className="admin-surface" style={{ padding: 22 }}>
            <div className="admin-section-head">
              <div>
                <p>Chi tiết vận đơn</p>
                <h2>
                  {current.orderId} · {current.trackingNumber}
                </h2>
              </div>
              <i className={`p3-badge ${shipmentBadgeClass(current.status)}`}>{current.status}</i>
            </div>

            <div className="p3-preflight-card">
              <b>Thông tin giao hàng & Bảo hiểm</b>
              <div className="p3-preflight-grid">
                <div>Đơn vị: <b>{current.carrierName}</b></div>
                <div>Cước chiều đi: <b>{formatPrice(current.shippingFee)}</b></div>
                <div>Giá trị đơn: <b>{formatPrice(current.orderValue)}</b></div>
                <div>
                  Khai giá bảo hiểm:{" "}
                  <b>{current.insuredValue > 0 ? formatPrice(current.insuredValue) : "Mức chuẩn (tối đa 4× cước)"}</b>
                </div>
                <div>Số lần giao thất bại: <b>{current.failedAttempts} / 3</b></div>
                <div>Cập nhật cuối: <b>{current.lastEventAt}</b></div>
              </div>
              <p style={{ margin: "10px 0 0", fontSize: 12, color: "var(--color-text-secondary)" }}>
                {current.lastNote}
              </p>
            </div>

            {current.status === "Giao thất bại" && (
              <div className="p3-conflict-box" style={{ marginTop: 14 }}>
                <b>Xử lý đơn giao thất bại 3 lần & Lưu kho hoàn trả 30 ngày</b>
                <p style={{ margin: "6px 0 10px" }}>
                  Áo in theo yêu cầu không hoàn tiền hàng nếu lỗi từ phía người nhận; xưởng giữ kho tối đa 30 ngày (còn {current.rtsDaysLeft || 28} ngày).
                </p>
                <div className="p3-protocol-actions">
                  <button
                    className="primary"
                    style={{ margin: 0 }}
                    onClick={() => handleResolveFail3(current.id, "CUSTOMER", "RESHIP")}
                  >
                    Lỗi người nhận · Gửi lại ({formatPrice(current.reshipFee || 35000)})
                  </button>
                  <button
                    className="outline"
                    onClick={() => handleResolveFail3(current.id, "CARRIER", "CLAIM")}
                  >
                    Lỗi giao vận · Yêu cầu bồi thường ({formatPrice(current.insuredValue || current.shippingFee * 4)})
                  </button>
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
