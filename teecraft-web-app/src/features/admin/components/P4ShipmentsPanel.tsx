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
import { PaginationBar } from "../../../components/ui/PaginationBar";
import {
  advanceAdminShipmentApi,
  ApiClientError,
  reshipAdminShipmentApi,
} from "../../../services/api.client";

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
  onSyncOrderStatus,
  backendOnline = false,
  onRefreshAll,
}: {
  shipments: ShipmentRecord[];
  setShipments: Dispatch<SetStateAction<ShipmentRecord[]>>;
  onSyncOrderStatus?: (orderId: string, nextOrderStatus: string) => void;
  backendOnline?: boolean;
  onRefreshAll?: () => Promise<void>;
}) {
  const [statusFilter, setStatusFilter] = useState<"Tất cả" | ShipmentStatus>("Tất cả");
  const [selectedId, setSelectedId] = useState<string>("SHP-1837");
  const [page, setPage] = useState(1);
  const [shipNotice, setShipNotice] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const fail3List = shipments.filter((s) => s.failedAttempts >= 3 || s.status === "Giao thất bại");
  const insuredCount = shipments.filter((s) => s.insuredValue > 0).length;
  const filtered =
    statusFilter === "Tất cả" ? shipments : shipments.filter((s) => s.status === statusFilter);
  const current = shipments.find((s) => s.id === selectedId) || filtered[0] || shipments[0];

  const handleAdvanceShipment = async (
    shipment: ShipmentRecord,
    nextStatus: "PickedUp" | "InTransit" | "Delivered" | "DeliveryFailed",
  ) => {
    setShipNotice("");
    if (backendOnline && shipment.apiShipmentId) {
      setBusyId(shipment.id);
      try {
        const res = await advanceAdminShipmentApi(shipment.apiShipmentId, { status: nextStatus });
        await onRefreshAll?.();
        setShipNotice(
          res.alertG4Triggered
            ? `Đơn ${shipment.orderId} đã kích hoạt cảnh báo giao thất bại 3/3 (cảnh báo mức cao)!`
            : nextStatus === "Delivered"
              ? `Đơn ${shipment.orderId} đã Giao thành công — Đã ghi Sổ cái 4 bên & Mở giữ tiền T+7.`
              : `Đã đồng bộ vận đơn ${shipment.trackingNumber} -> ${nextStatus}.`,
        );
      } catch (err) {
        setShipNotice(
          err instanceof ApiClientError ? err.message : "Không thể cập nhật vận đơn 3PL.",
        );
      } finally {
        setBusyId(null);
      }
      return;
    }

    if (nextStatus === "Delivered") {
      setShipments((prev) =>
        prev.map((s) =>
          s.id === shipment.id
            ? {
                ...s,
                status: "Giao thành công",
                lastEventAt: new Date().toLocaleString("vi-VN"),
                lastNote:
                  "Khách đã nhận hàng thành công — mở thời hạn bảo hành đổi trả 7 ngày và bắt đầu đếm Escrow T+7.",
              }
            : s,
        ),
      );
      onSyncOrderStatus?.(shipment.orderId, "Hoàn tất");
    }
  };

  const handleResolveFail3 = async (shipId: string, party: FaultParty, action: "RESHIP" | "CLAIM") => {
    const target = shipments.find((s) => s.id === shipId);
    if (backendOnline && target?.apiShipmentId && action === "RESHIP") {
      setBusyId(shipId);
      try {
        await reshipAdminShipmentApi(target.apiShipmentId, party);
        await onRefreshAll?.();
        setShipNotice(`Đã tạo lệnh gửi lại cho ${target.orderId} (Bên chịu lỗi: ${party}).`);
      } catch (err) {
        setShipNotice(err instanceof ApiClientError ? err.message : "Không thể xử lý gửi lại.");
      } finally {
        setBusyId(null);
      }
      return;
    }

    setShipments((prev) =>
      prev.map((s) => {
        if (s.id !== shipId) return s;
        if (action === "RESHIP") {
          onSyncOrderStatus?.(s.orderId, "Đang giao");
          return {
            ...s,
            faultParty: party,
            failedAttempts: 0,
            status: "Đang vận chuyển",
            lastEventAt: new Date().toLocaleString("vi-VN"),
            lastNote:
              party === "CUSTOMER"
                ? `Khách đã thanh toán phí gửi lại (${formatPrice(s.reshipFee || 35000)}) — Xuất kho lưu hoàn trả gửi lại lần 2.`
                : "Đơn vị vận chuyển nhận lỗi — Giao lại miễn phí cho khách.",
          };
        }
        return {
          ...s,
          faultParty: party,
          lastEventAt: new Date().toLocaleString("vi-VN"),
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

      {shipNotice && (
        <div
          className="p3-signed-bar"
          style={{ background: "var(--brand-primary-soft)", borderColor: "var(--brand-primary)" }}
        >
          <span>
            <Icon name="check" size={14} /> {shipNotice}
          </span>
          <button className="outline" onClick={() => setShipNotice("")}>
            Đóng
          </button>
        </div>
      )}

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
                  Lưu kho hoàn trả tối đa {s.rtsDaysLeft || 30} ngày - Bấm để chọn gửi lại (khách chịu phí) hoặc yêu cầu vận chuyển bồi thường.
                </small>
              </div>
            </button>
          ))}
        </div>
      )}

      <div className="metric-grid tc-kpi-4">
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
            onClick={() => {
              setStatusFilter(st);
              setPage(1);
            }}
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
          <div className="admin-table-wrap" style={{ overflowX: "auto" }}>
            <div
              className="admin-order-row admin-table-head"
              style={{ gridTemplateColumns: "110px 1fr 110px 100px 80px 125px", minWidth: 660 }}
            >
              <span>Mã đơn</span>
              <span>Khách hàng & Mã vận đơn</span>
              <span>Đơn vị giao</span>
              <span>Khai giá</span>
              <span>Thất bại</span>
              <span>Trạng thái</span>
            </div>
            {filtered.slice((page - 1) * 10, page * 10).map((s) => (
              <div
                key={s.id}
                className="admin-order-row"
                onClick={() => setSelectedId(s.id)}
                style={{
                  gridTemplateColumns: "110px 1fr 110px 100px 80px 125px",
                  minWidth: 660,
                  cursor: "pointer",
                  background: current?.id === s.id ? "var(--brand-primary-soft)" : undefined,
                }}
              >
                <b title={s.orderId}>{s.orderId.length > 12 ? `${s.orderId.slice(0, 11)}…` : s.orderId}</b>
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
          <PaginationBar
            page={page}
            totalItems={filtered.length}
            pageSize={10}
            onPageChange={setPage}
            itemLabel="vận đơn"
          />
        </section>

        {current && (
          <section className="admin-surface" style={{ padding: 22 }}>
            <div className="admin-section-head">
              <div>
                <p>Chi tiết vận đơn</p>
                <h2>
                  {current.orderId} - {current.trackingNumber}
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
                    Lỗi người nhận - Gửi lại ({formatPrice(current.reshipFee || 35000)})
                  </button>
                  <button
                    className="outline"
                    onClick={() => handleResolveFail3(current.id, "CARRIER", "CLAIM")}
                  >
                    Lỗi giao vận - Yêu cầu bồi thường ({formatPrice(current.insuredValue || current.shippingFee * 4)})
                  </button>
                </div>
              </div>
            )}

            {(current.status === "Đã tạo vận đơn" ||
              current.status === "Đã lấy hàng" ||
              current.status === "Đang vận chuyển") && (
              <div className="p3-protocol-actions" style={{ marginTop: 14, flexWrap: "wrap", gap: 8 }}>
                {current.status === "Đã tạo vận đơn" && (
                  <button
                    className="outline"
                    disabled={busyId === current.id}
                    onClick={() => handleAdvanceShipment(current, "PickedUp")}
                  >
                    Shipper đã lấy hàng
                  </button>
                )}
                {(current.status === "Đã tạo vận đơn" || current.status === "Đã lấy hàng") && (
                  <button
                    className="outline"
                    disabled={busyId === current.id}
                    onClick={() => handleAdvanceShipment(current, "InTransit")}
                  >
                    Đang giao hàng
                  </button>
                )}
                {(current.status === "Đã lấy hàng" || current.status === "Đang vận chuyển") && (
                  <button
                    className="reject-button"
                    disabled={busyId === current.id}
                    onClick={() => handleAdvanceShipment(current, "DeliveryFailed")}
                  >
                    Báo giao thất bại (+1)
                  </button>
                )}
                <button
                  className="approve-button"
                  disabled={busyId === current.id}
                  onClick={() => handleAdvanceShipment(current, "Delivered")}
                >
                  <Icon name="check" size={16} /> Xác nhận đã giao thành công
                </button>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
