import { useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { ProductionOrder, ProductionOrderStatus } from "../../../domain/fulfillment";
import type { StoreOrder } from "../../../domain/order";
import type { ReturnRequest } from "../../../domain/return-request";
import { formatPrice } from "../../../data/products.mock";
import { DashboardShell } from "../../../components/layout/DashboardShell";
import { Icon } from "../../../components/ui/Icon";
import { formatNowTimestamp, mapProductionStatusToStoreStatus } from "../../fulfillment";

const FACTORY_STAGE_LABEL: Record<ProductionOrderStatus, string> = {
  Pending: "Chờ xưởng xác nhận",
  Sending: "Đang chuyển đến xưởng",
  Acknowledged: "Đã tiếp nhận (Chờ in)",
  Retrying: "Đang chờ nhận lại",
  FailedFinal: "Lỗi tiếp nhận",
  InProduction: "Đang in trên chuyền",
  Packed: "Đã đóng gói chờ giao",
  Revoked: "Đã thu hồi hủy đơn",
};

export function Factory({
  productionOrders,
  setProductionOrders,
  setOrders,
  returnRequests,
}: {
  productionOrders: ProductionOrder[];
  setProductionOrders: Dispatch<SetStateAction<ProductionOrder[]>>;
  setOrders: Dispatch<SetStateAction<StoreOrder[]>>;
  returnRequests: ReturnRequest[];
}) {
  const [active, setActive] = useState("Tổng quan sản xuất");
  const [stageFilter, setStageFilter] = useState<"Tất cả" | ProductionOrderStatus>("Tất cả");
  const [notice, setNotice] = useState("");

  const queueOrders = productionOrders.filter(
    (po) => po.status !== "FailedFinal" && po.status !== "Revoked",
  );
  const waitingAck = queueOrders.filter((po) => po.status === "Pending" || po.status === "Acknowledged");
  const printingNow = queueOrders.filter((po) => po.status === "InProduction");
  const packedNow = queueOrders.filter((po) => po.status === "Packed");
  const reprintQueue = returnRequests.filter((r) => r.solution === "In lại (Reprint)");

  const filteredQueue =
    stageFilter === "Tất cả"
      ? productionOrders
      : productionOrders.filter((po) => po.status === stageFilter);

  const advanceFactoryStage = (po: ProductionOrder, nextStatus: ProductionOrderStatus) => {
    const ts = formatNowTimestamp();
    setProductionOrders((prev) =>
      prev.map((item) =>
        item.id === po.id
          ? {
              ...item,
              status: nextStatus,
              updatedAt: ts,
              history: [
                ...item.history,
                {
                  id: `PSH-FAC-${Date.now()}`,
                  fromStatus: item.status,
                  toStatus: nextStatus,
                  actor: "Xưởng in CoolXPrint",
                  source: "Inbound Callback",
                  note:
                    nextStatus === "Acknowledged"
                      ? "Xưởng đã kiểm tra file in 300 DPI và xác nhận tiếp nhận đơn."
                      : nextStatus === "InProduction"
                        ? "Xưởng đã đưa phôi áo vào máy in DTG."
                        : "Đã in, kiểm tra chất lượng và đóng gói sẵn sàng bàn giao 3PL.",
                  timestamp: ts,
                },
              ],
            }
          : item,
      ),
    );
    const storeMapped = mapProductionStatusToStoreStatus(nextStatus);
    if (storeMapped) {
      setOrders((prev) => prev.map((o) => (o.id === po.orderId ? { ...o, status: storeMapped } : o)));
    }
    setNotice(`Đã cập nhật ${po.id} (${po.orderId}) sang trạng thái "${FACTORY_STAGE_LABEL[nextStatus]}".`);
  };

  const handleFactoryRevokeDecision = (po: ProductionOrder, accept: boolean) => {
    const ts = formatNowTimestamp();
    if (accept) {
      advanceFactoryStage(po, "Revoked");
      return;
    }
    setProductionOrders((prev) =>
      prev.map((item) =>
        item.id === po.id
          ? {
              ...item,
              revokeConflict409: true,
              updatedAt: ts,
              history: [
                ...item.history,
                {
                  id: `PSH-FAC-NO-${Date.now()}`,
                  fromStatus: item.status,
                  toStatus: item.status,
                  actor: "Xưởng in CoolXPrint",
                  source: "Inbound Callback",
                  note: "Áo đã đưa lên dây chuyền in nên không thể hủy — tiếp tục hoàn thiện đơn.",
                  timestamp: ts,
                },
              ],
            }
          : item,
      ),
    );
    setNotice(`Đã phản hồi từ chối hủy đơn ${po.id} do sản phẩm đang được in.`);
  };

  const completedCount = packedNow.length + printingNow.length;
  const grossEarnings = (completedCount + 8) * 140000;
  const defectDeduction = 140000;
  const netEarnings = grossEarnings - defectDeduction;

  return (
    <DashboardShell role="factory" active={active} setActive={setActive}>
      <div className="dash-head admin-page-head">
        <div>
          <p>Không gian đối tác sản xuất</p>
          <h1>
            {active === "Tổng quan sản xuất"
              ? "Tổng quan Ca sản xuất"
              : active === "Hàng đợi sản xuất"
                ? "Hàng đợi In ấn & Đóng gói"
                : active === "Yêu cầu hủy & In lại"
                  ? "Xử lý Yêu cầu Hủy & Đơn In lại"
                  : "Đối soát Thu nhập Xưởng"}
          </h1>
          <span>
            Nhận tệp in chuẩn 300 DPI từ TeeCraft, cập nhật tiến độ từng công đoạn và theo dõi thu nhập cuối kỳ.
          </span>
        </div>
      </div>

      {notice && (
        <div className="p3-signed-bar" style={{ background: "var(--brand-primary-soft)", borderColor: "var(--brand-primary)" }}>
          <span>
            <Icon name="check" size={14} /> {notice}
          </span>
          <button className="outline" onClick={() => setNotice("")}>
            Đóng
          </button>
        </div>
      )}

      {active === "Tổng quan sản xuất" && (
        <>
          <div className="metric-grid" style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
            <div className="accent">
              <span>Chờ tiếp nhận / In</span>
              <b>{String(waitingAck.length).padStart(2, "0")}</b>
              <small>Đơn mới từ sàn TeeCraft</small>
            </div>
            <div>
              <span>Đang in trên chuyền</span>
              <b>{String(printingNow.length).padStart(2, "0")}</b>
              <small>Cam kết hoàn tất trong 24 giờ</small>
            </div>
            <div>
              <span>Đã đóng gói chờ lấy</span>
              <b>{String(packedNow.length).padStart(2, "0")}</b>
              <small>Đợi đơn vị vận chuyển qua lấy</small>
            </div>
            <div>
              <span>Yêu cầu in lại</span>
              <b>{String(reprintQueue.length).padStart(2, "0")}</b>
              <small>Đơn xử lý lại sau đổi trả</small>
            </div>
          </div>

          <section className="admin-surface admin-data-section">
            <div className="admin-section-head">
              <div>
                <p>Việc cần làm ngay</p>
                <h2>Đơn hàng đang chờ xưởng xử lý</h2>
              </div>
              <button className="primary" style={{ margin: 0 }} onClick={() => setActive("Hàng đợi sản xuất")}>
                Mở hàng đợi sản xuất
              </button>
            </div>
            <div className="admin-table-wrap">
              <div
                className="admin-order-row admin-table-head"
                style={{ gridTemplateColumns: "130px 1.4fr 150px 140px 210px" }}
              >
                <span>Mã sản xuất</span>
                <span>Mẫu áo & Quy cách in</span>
                <span>Trạng thái</span>
                <span>Cập nhật</span>
                <span>Thao tác công đoạn</span>
              </div>
              {queueOrders.slice(0, 5).map((po) => (
                <div
                  key={po.id}
                  className="admin-order-row"
                  style={{ gridTemplateColumns: "130px 1.4fr 150px 140px 210px" }}
                >
                  <div>
                    <b>{po.id}</b>
                    <small style={{ display: "block", color: "var(--color-text-tertiary)" }}>{po.orderId}</small>
                  </div>
                  <div className="p3-po-item-cell">
                    <img src={po.items[0]?.image} alt={po.items[0]?.productName} />
                    <div>
                      <b>{po.items[0]?.productName}</b>
                      <small style={{ display: "block", color: "var(--color-text-secondary)" }}>
                        {po.items[0]?.color} · Size {po.items[0]?.size} · SL {po.items[0]?.quantity} ·{" "}
                        {po.items[0]?.printSide === "FRONT" ? "Mặt trước" : po.items[0]?.printSide === "BACK" ? "Mặt sau" : "Trước & Sau"}
                      </small>
                    </div>
                  </div>
                  <i className={`p3-badge ${po.status.toLowerCase()}`}>{FACTORY_STAGE_LABEL[po.status]}</i>
                  <span>{po.updatedAt}</span>
                  <div>
                    {po.status === "Pending" && (
                      <button className="primary" style={{ margin: 0, padding: "7px 12px", fontSize: 12 }} onClick={() => advanceFactoryStage(po, "Acknowledged")}>
                        Xác nhận tiếp nhận
                      </button>
                    )}
                    {po.status === "Acknowledged" && (
                      <button className="primary" style={{ margin: 0, padding: "7px 12px", fontSize: 12 }} onClick={() => advanceFactoryStage(po, "InProduction")}>
                        Bắt đầu in áo
                      </button>
                    )}
                    {po.status === "InProduction" && (
                      <button className="approve-button" style={{ minHeight: 34, padding: "0 12px", fontSize: 12 }} onClick={() => advanceFactoryStage(po, "Packed")}>
                        Báo đã đóng gói
                      </button>
                    )}
                    {po.status === "Packed" && (
                      <small style={{ color: "var(--color-success)", fontWeight: 700 }}>Chờ bàn giao vận chuyển</small>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {active === "Hàng đợi sản xuất" && (
        <>
          <div className="p3-subtabs">
            {(["Tất cả", "Pending", "Acknowledged", "InProduction", "Packed", "Revoked"] as const).map((st) => (
              <button
                key={st}
                className={stageFilter === st ? "active" : ""}
                onClick={() => setStageFilter(st)}
              >
                {st === "Tất cả" ? "Tất cả đơn" : FACTORY_STAGE_LABEL[st]}{" "}
                <span className="p3-count-pill">
                  {st === "Tất cả"
                    ? productionOrders.length
                    : productionOrders.filter((p) => p.status === st).length}
                </span>
              </button>
            ))}
          </div>

          <section className="admin-surface admin-data-section">
            <div className="admin-section-head">
              <div>
                <p>Danh sách đơn sản xuất</p>
                <h2>{filteredQueue.length} đơn hàng tại xưởng</h2>
              </div>
            </div>
            <div className="admin-table-wrap">
              <div
                className="admin-order-row admin-table-head"
                style={{ gridTemplateColumns: "125px 1.4fr 140px 150px 260px" }}
              >
                <span>Mã lệnh</span>
                <span>Mẫu áo & Mặt in</span>
                <span>Tệp in gốc</span>
                <span>Trạng thái</span>
                <span>Cập nhật tiến độ</span>
              </div>
              {filteredQueue.map((po) => (
                <div
                  key={po.id}
                  className="admin-order-row"
                  style={{ gridTemplateColumns: "125px 1.4fr 140px 150px 260px" }}
                >
                  <div>
                    <b>{po.id}</b>
                    <small style={{ display: "block", color: "var(--color-text-tertiary)" }}>{po.orderId}</small>
                  </div>
                  <div className="p3-po-item-cell">
                    <img src={po.items[0]?.image} alt={po.items[0]?.productName} />
                    <div>
                      <b>{po.items[0]?.productName}</b>
                      <small style={{ display: "block", color: "var(--color-text-secondary)" }}>
                        {po.items[0]?.color} · Size {po.items[0]?.size} · SL {po.items[0]?.quantity}
                      </small>
                    </div>
                  </div>
                  <button
                    className="outline"
                    onClick={() => setNotice(`Đang tải tệp in chất lượng cao (300 DPI) cho ${po.id}...`)}
                  >
                    Tải tệp in (24h)
                  </button>
                  <i className={`p3-badge ${po.status.toLowerCase()}`}>{FACTORY_STAGE_LABEL[po.status]}</i>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {po.status === "Pending" && (
                      <button className="primary" style={{ margin: 0, padding: "7px 12px", fontSize: 12 }} onClick={() => advanceFactoryStage(po, "Acknowledged")}>
                        Xác nhận nhận đơn
                      </button>
                    )}
                    {po.status === "Acknowledged" && (
                      <button className="primary" style={{ margin: 0, padding: "7px 12px", fontSize: 12 }} onClick={() => advanceFactoryStage(po, "InProduction")}>
                        Chuyển sang Đang in
                      </button>
                    )}
                    {po.status === "InProduction" && (
                      <button className="approve-button" style={{ minHeight: 34, padding: "0 12px", fontSize: 12 }} onClick={() => advanceFactoryStage(po, "Packed")}>
                        Hoàn tất đóng gói
                      </button>
                    )}
                    {(po.status === "Packed" || po.status === "Revoked" || po.status === "FailedFinal") && (
                      <span style={{ fontSize: 12, color: "var(--color-text-tertiary)" }}>Đã hoàn tất khâu xưởng</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {active === "Yêu cầu hủy & In lại" && (
        <div className="dashboard-grid admin-content">
          <section className="admin-surface admin-data-section" style={{ margin: 0 }}>
            <div className="admin-section-head">
              <div>
                <p>Yêu cầu thu hồi đơn từ khách / sàn</p>
                <h2>Xác nhận khả năng hủy đơn</h2>
              </div>
            </div>
            <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
              {productionOrders
                .filter((po) => po.status === "Acknowledged" || po.status === "InProduction")
                .slice(0, 4)
                .map((po) => (
                  <div key={po.id} className="p3-preflight-card">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <div>
                        <b>{po.id} · {po.orderId}</b>
                        <small style={{ display: "block", color: "var(--color-text-secondary)" }}>
                          {po.items[0]?.productName} · Trạng thái hiện tại: {FACTORY_STAGE_LABEL[po.status]}
                        </small>
                      </div>
                      {po.status === "Acknowledged" ? (
                        <button className="outline" onClick={() => handleFactoryRevokeDecision(po, true)}>
                          Chấp nhận thu hồi (Chưa in)
                        </button>
                      ) : (
                        <button className="reject-button" onClick={() => handleFactoryRevokeDecision(po, false)}>
                          Từ chối hủy (Đang in)
                        </button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </section>

          <section className="admin-surface admin-data-section" style={{ margin: 0 }}>
            <div className="admin-section-head">
              <div>
                <p>Đơn cần sản xuất bù</p>
                <h2>Danh sách yêu cầu in lại</h2>
              </div>
            </div>
            <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
              {reprintQueue.map((r) => (
                <div key={r.id} className="p3-preflight-card">
                  <b>{r.code} · Đơn {r.orderId}</b>
                  <small style={{ display: "block", color: "var(--color-text-secondary)", marginTop: 4 }}>
                    {r.itemName} · Lý do: {r.reason}
                  </small>
                  <small style={{ display: "block", color: "var(--brand-primary-ink)", marginTop: 4, fontWeight: 700 }}>
                    Trạng thái: {r.status}
                  </small>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {active === "Đối soát thu nhập" && (
        <>
          <div className="metric-grid" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
            <div>
              <span>Tổng tiền phôi & công in kỳ này</span>
              <b>{formatPrice(grossEarnings)}</b>
              <small>Đơn giá chuẩn 140.000đ / áo hoàn thiện</small>
            </div>
            <div>
              <span>Khoản cấn trừ lỗi sản xuất</span>
              <b style={{ color: "var(--color-danger)" }}>−{formatPrice(defectDeduction)}</b>
              <small>1 đơn lỗi in lệch khung cần hoàn khách</small>
            </div>
            <div className="accent">
              <span>Thực nhận cuối kỳ đối soát</span>
              <b>{formatPrice(netEarnings)}</b>
              <small>Chuyển khoản định kỳ ngày 15 & cuối tháng</small>
            </div>
          </div>

          <section className="admin-surface admin-data-section">
            <div className="admin-section-head">
              <div>
                <p>Chi tiết sản lượng tính tiền</p>
                <h2>Bảng kê công in theo đơn hàng</h2>
              </div>
            </div>
            <div className="admin-table-wrap">
              <div
                className="admin-order-row admin-table-head"
                style={{ gridTemplateColumns: "130px 1.4fr 110px 140px 160px" }}
              >
                <span>Mã lệnh</span>
                <span>Sản phẩm</span>
                <span>Số lượng</span>
                <span>Đơn giá xưởng</span>
                <span>Tình trạng quyết toán</span>
              </div>
              {productionOrders.slice(0, 6).map((po) => (
                <div
                  key={po.id}
                  className="admin-order-row"
                  style={{ gridTemplateColumns: "130px 1.4fr 110px 140px 160px" }}
                >
                  <b>{po.id}</b>
                  <span>{po.items[0]?.productName}</span>
                  <span>{po.items[0]?.quantity || 1} áo</span>
                  <b>{po.status === "Revoked" ? "0 ₫" : formatPrice(140000 * (po.items[0]?.quantity || 1))}</b>
                  <i className={`p3-badge ${po.status === "Packed" ? "packed" : po.status === "Revoked" ? "neutral" : "warning"}`}>
                    {po.status === "Packed" ? "Đủ điều kiện thanh toán" : po.status === "Revoked" ? "Đã hủy trước in" : "Chờ hoàn tất"}
                  </i>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </DashboardShell>
  );
}
