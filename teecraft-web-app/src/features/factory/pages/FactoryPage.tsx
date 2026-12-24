import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { ProductionOrder, ProductionOrderStatus } from "../../../domain/fulfillment";
import type { StoreOrder } from "../../../domain/order";
import type { ReturnRequest } from "../../../domain/return-request";
import { formatPrice } from "../../../data/products.mock";
import { DashboardShell } from "../../../components/layout/DashboardShell";
import { Icon } from "../../../components/ui/Icon";
import { PaginationBar } from "../../../components/ui/PaginationBar";
import {
  advanceProductionOrderApi,
  decideFactoryRevokeApi,
  fetchFactoryEarningsApi,
  type FactoryEarning,
  ApiClientError,
  type ApiRole,
  fetchAdminReturnsApi,
  fetchProductionOrdersApi,
  fetchProductionPrintFilesApi,
} from "../../../services/api.client";
import {
  mapApiProductionOrderToUi,
  mapApiReturnRecordToAdminUi,
} from "../../../services/staff.adapter";
import { formatNowTimestamp, mapProductionStatusToStoreStatus } from "../../fulfillment";
import { cleanPartnerName } from "../../../utils/display";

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
  backendOnline = false,
  authRole,
  authUserName,
}: {
  productionOrders: ProductionOrder[];
  setProductionOrders: Dispatch<SetStateAction<ProductionOrder[]>>;
  setOrders: Dispatch<SetStateAction<StoreOrder[]>>;
  returnRequests: ReturnRequest[];
  backendOnline?: boolean;
  authRole?: ApiRole;
  authUserName?: string;
}) {
  const [active, setActive] = useState("Tổng quan sản xuất");
  const [stageFilter, setStageFilter] = useState<"Tất cả" | ProductionOrderStatus>("Tất cả");
  const [queuePage, setQueuePage] = useState(1);
  const [cancelPage, setCancelPage] = useState(1);
  const [earningsPage, setEarningsPage] = useState(1);
  const [notice, setNotice] = useState("");
  const [printFileBar, setPrintFileBar] = useState<{
    orderCode: string;
    files: Array<{ title: string; color: string; size: string; quantity: number; url: string }>;
  } | null>(null);
  const [liveQueue, setLiveQueue] = useState<ProductionOrder[] | null>(null);
  const [liveReprints, setLiveReprints] = useState<ReturnRequest[] | null>(null);
  const [busyPoId, setBusyPoId] = useState<string | null>(null);

  const [earnings, setEarnings] = useState<FactoryEarning[] | null>(null);
  const [loadError, setLoadError] = useState("");

  const refreshFactoryData = async () => {
    if (!backendOnline) return;
    try {
      const [poRes, retRes, ledger] = await Promise.all([
        fetchProductionOrdersApi(),
        fetchAdminReturnsApi("Approved").catch(() => null),
        fetchFactoryEarningsApi().catch(() => null),
      ]);
      const mappedPos = poRes.items.map((r, idx) => mapApiProductionOrderToUi(r, idx));
      setLiveQueue(mappedPos);
      setProductionOrders(mappedPos);
      setEarnings(ledger?.items ?? null);
      setLoadError(retRes ? "" : "Không tải được danh sách in lại.");
      setLiveReprints(
        (retRes?.items ?? [])
          .filter((r) => r.resolution_type === "REPRINT")
          .map((r, idx) => mapApiReturnRecordToAdminUi(r, idx)),
      );
    } catch {
      setLoadError("Không đồng bộ được dữ liệu xưởng. Hãy thử lại.");
    }
  };

  useEffect(() => {
    setPrintFileBar(null);
    setNotice("");
    refreshFactoryData();
  }, [backendOnline, active]);

  const activeQueueAll = backendOnline ? liveQueue ?? [] : productionOrders;
  const queueOrders = activeQueueAll.filter(
    (po) => po.status !== "FailedFinal" && po.status !== "Revoked",
  );
  const waitingAck = queueOrders.filter(
    (po) => po.status === "Pending" || po.status === "Acknowledged",
  );
  const printingNow = queueOrders.filter((po) => po.status === "InProduction");
  const packedNow = queueOrders.filter((po) => po.status === "Packed");
  const activeReturns = backendOnline ? liveReprints ?? [] : returnRequests;
  const reprintQueue = activeReturns.filter((r) => r.solution === "In lại (Reprint)");

  const filteredQueue =
    stageFilter === "Tất cả"
      ? activeQueueAll
      : activeQueueAll.filter((po) => po.status === stageFilter);

  const handleOpenPrintFile = async (po: ProductionOrder) => {
    if (backendOnline && po.apiProductionOrderId) {
      try {
        const res = await fetchProductionPrintFilesApi(po.apiProductionOrderId);
        if (res.files.length === 0) {
          setNotice(`Lệnh ${po.id} không có tệp in chi tiết đính kèm.`);
          return;
        }
        setPrintFileBar({ orderCode: res.orderCode, files: res.files });
        setNotice(
          `Đã tạo liên kết bảo mật 24h tải tệp in gốc (300 DPI) cho đơn ${res.orderCode}.`,
        );
      } catch (err) {
        setNotice(
          err instanceof ApiClientError ? err.message : "Không thể lấy Signed URL tệp in.",
        );
      }
      return;
    }
    setNotice(`Đang tải tệp in chất lượng cao (300 DPI) cho ${po.id}...`);
  };

  const advanceFactoryStage = async (
    po: ProductionOrder,
    nextStatus: "Acknowledged" | "InProduction" | "Packed",
  ) => {
    if (backendOnline && po.apiProductionOrderId) {
      setBusyPoId(po.id);
      try {
        await advanceProductionOrderApi(po.apiProductionOrderId, { status: nextStatus });
        await refreshFactoryData();
        setNotice(
          `Đã đồng bộ ${po.id} (${po.orderId}) sang trạng thái "${FACTORY_STAGE_LABEL[nextStatus]}" (đồng bộ bộ phận Giao vận).`,
        );
      } catch (err) {
        setNotice(
          err instanceof ApiClientError ? err.message : "Không thể cập nhật tiến độ xưởng.",
        );
      } finally {
        setBusyPoId(null);
      }
      return;
    }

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
                  actor: cleanPartnerName(item.partnerName) || "Xưởng in",
                  source: "Inbound Callback",
                  note:
                    nextStatus === "Acknowledged"
                      ? "Xưởng đã kiểm tra file in 300 DPI và xác nhận tiếp nhận đơn."
                      : nextStatus === "InProduction"
                        ? "Xưởng đã đưa phôi áo vào máy in DTG."
                        : "Đã in, kiểm tra chất lượng và đóng gói sẵn sàng bàn giao đơn vị vận chuyển.",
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

  const handleFactoryRevokeDecision = async (po: ProductionOrder, accept: boolean) => {
    if (!backendOnline || !po.apiOrderId || !po.apiProductionOrderId || busyPoId) return;
    setBusyPoId(po.id);
    try {
      const result = await decideFactoryRevokeApi(po.apiOrderId, po.apiProductionOrderId, accept);
      setNotice(result.refund?.status === "Failed"
        ? "Đã hủy đơn nhưng hoàn tiền thất bại. Vui lòng liên hệ quản trị viên."
        : result.canceled ? "Đã thu hồi lệnh in và hủy đơn." : "Đã từ chối hủy và ghi nhận đơn đang in.");
    } catch (err) {
      setNotice(err instanceof ApiClientError ? err.message : "Không xác nhận được quyết định của xưởng.");
    } finally {
      await refreshFactoryData();
      setBusyPoId(null);
    }
  };

  const revokeCandidates = activeQueueAll.filter((po) => po.revokeReason && po.status === "Acknowledged");
  const currentCancelPage = Math.min(cancelPage, Math.max(1, Math.ceil(revokeCandidates.length / 8)));
  const ledger = earnings ?? [];
  const grossEarnings = ledger.reduce((sum, row) => sum + Number(row.gross), 0);
  const defectDeduction = ledger.reduce((sum, row) => sum + Number(row.deduction), 0);
  const netEarnings = grossEarnings - defectDeduction;

  return (
    <DashboardShell
      role="factory"
      active={active}
      setActive={setActive}
      displayName={authUserName}
      profileLabel={authRole === "ADMIN" ? "Quản trị viên" : "Nhân viên vận hành xưởng"}
    >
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
            {active === "Yêu cầu hủy & In lại"
              ? "Xử lý yêu cầu thu hồi lệnh in trước khi sản xuất và ưu tiên các đơn in lại do lỗi chất lượng."
              : active === "Đối soát thu nhập"
                ? "Tổng hợp các khoản đã ghi sổ theo lệnh sản xuất, bao gồm tiền công và cấn trừ lỗi xưởng."
                : "Nhận tệp in chuẩn 300 DPI từ TeeCraft (hiệu lực 24h), cập nhật tiến độ và bàn giao đơn vị vận chuyển khi Đóng gói."}
          </span>
        </div>
        {backendOnline && (
          <button className="outline" onClick={refreshFactoryData}>
            <Icon name="refresh" size={15} /> Đồng bộ hàng đợi
          </button>
        )}
      </div>

      {loadError && <p role="alert">{loadError}</p>}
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

      {printFileBar && (
        <div className="p3-signed-bar" style={{ background: "#f8fafc", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
          <div>
            <b>Tệp in gốc 24h — Đơn {printFileBar.orderCode}:</b>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 4 }}>
              {printFileBar.files.map((f, i) => (
                <a
                  key={i}
                  href={f.url}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: "var(--brand-primary-ink)", fontWeight: 700, textDecoration: "underline", fontSize: 13 }}
                >
                  {f.title} ({f.color}/{f.size} - SL {f.quantity}) ↗
                </a>
              ))}
            </div>
          </div>
          <button className="outline" onClick={() => setPrintFileBar(null)}>
            Ẩn link
          </button>
        </div>
      )}

      {active === "Tổng quan sản xuất" && (
        <>
          <div className="metric-grid tc-kpi-4">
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
              <small>Tự động đẩy sang đơn vị vận chuyển</small>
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
              {queueOrders.slice(0, 8).map((po) => (
                <div
                  key={po.apiProductionOrderId || po.id}
                  className="admin-order-row"
                  style={{ gridTemplateColumns: "130px 1.4fr 150px 140px 210px" }}
                >
                  <div>
                    <b>{po.id}</b>
                    <small style={{ display: "block", color: "var(--color-text-tertiary)" }}>{po.orderId}</small>
                    {po.partnerName && (
                      <small style={{ display: "block", overflowWrap: "anywhere" }}>{cleanPartnerName(po.partnerName)}</small>
                    )}
                  </div>
                  <div className="p3-po-item-cell">
                    <img src={po.items[0]?.image} alt={po.items[0]?.productName} />
                    <div>
                      <b>{po.items[0]?.productName || po.orderId}</b>
                      <small style={{ display: "block", color: "var(--color-text-secondary)" }}>
                        {po.items[0]?.color} - Size {po.items[0]?.size} - SL {po.items[0]?.quantity || 1} - 
                        {po.items[0]?.printSide === "FRONT"
                          ? "Mặt trước"
                          : po.items[0]?.printSide === "BACK"
                            ? "Mặt sau"
                            : "Trước & Sau"}
                      </small>
                    </div>
                  </div>
                  <i className={`p3-badge ${po.status.toLowerCase()}`}>{FACTORY_STAGE_LABEL[po.status]}</i>
                  <span>{po.updatedAt}</span>
                  <div>
                    {po.status === "Pending" && (
                      <button
                        className="primary"
                        style={{ margin: 0, padding: "7px 12px", fontSize: 12 }}
                        disabled={busyPoId === po.id}
                        onClick={() => advanceFactoryStage(po, "Acknowledged")}
                      >
                        Xác nhận tiếp nhận
                      </button>
                    )}
                    {po.revokeReason && (
                      <button className="outline" onClick={() => setActive("Yêu cầu hủy & In lại")}>
                        Xử lý yêu cầu hủy
                      </button>
                    )}
                    {po.status === "Acknowledged" && !po.revokeReason && (
                      <button
                        className="primary"
                        style={{ margin: 0, padding: "7px 12px", fontSize: 12 }}
                        disabled={busyPoId === po.id}
                        onClick={() => advanceFactoryStage(po, "InProduction")}
                      >
                        Bắt đầu in áo
                      </button>
                    )}
                    {po.status === "InProduction" && (
                      <button
                        className="approve-button"
                        style={{ minHeight: 34, padding: "0 12px", fontSize: 12 }}
                        disabled={busyPoId === po.id}
                        onClick={() => advanceFactoryStage(po, "Packed")}
                      >
                        Báo đã đóng gói
                      </button>
                    )}
                    {po.status === "Packed" && (
                      <small style={{ color: "var(--color-success)", fontWeight: 700 }}>
                        Đã bàn giao vận chuyển
                      </small>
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
                onClick={() => {
                  setStageFilter(st);
                  setQueuePage(1);
                }}
              >
                {st === "Tất cả" ? "Tất cả đơn" : FACTORY_STAGE_LABEL[st]}{" "}
                <span className="p3-count-pill">
                  {st === "Tất cả"
                    ? activeQueueAll.length
                    : activeQueueAll.filter((p) => p.status === st).length}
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
              {filteredQueue.slice((queuePage - 1) * 8, queuePage * 8).map((po) => (
                <div
                  key={po.apiProductionOrderId || po.id}
                  className="admin-order-row"
                  style={{ gridTemplateColumns: "125px 1.4fr 140px 150px 260px" }}
                >
                  <div>
                    <b>{po.id}</b>
                    <small style={{ display: "block", color: "var(--color-text-tertiary)" }}>{po.orderId}</small>
                    {po.partnerName && (
                      <small style={{ display: "block", overflowWrap: "anywhere" }}>{cleanPartnerName(po.partnerName)}</small>
                    )}
                  </div>
                  <div className="p3-po-item-cell">
                    <img src={po.items[0]?.image} alt={po.items[0]?.productName} />
                    <div>
                      <b>
                        {po.items[0]?.productName || po.orderId}
                        {po.items.length > 1 ? ` (+${po.items.length - 1} mẫu)` : ""}
                      </b>
                      <small style={{ display: "block", color: "var(--color-text-secondary)" }}>
                        {po.items[0]?.color} - Size {po.items[0]?.size} - Tổng SL{" "}
                        {po.items.reduce((s, it) => s + (it.quantity || 1), 0)}
                      </small>
                    </div>
                  </div>
                  <button className="outline" onClick={() => handleOpenPrintFile(po)}>
                    Tải tệp in (24h)
                  </button>
                  <i className={`p3-badge ${po.status.toLowerCase()}`}>{FACTORY_STAGE_LABEL[po.status]}</i>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {po.status === "Pending" && (
                      <button
                        className="primary"
                        style={{ margin: 0, padding: "7px 12px", fontSize: 12 }}
                        disabled={busyPoId === po.id}
                        onClick={() => advanceFactoryStage(po, "Acknowledged")}
                      >
                        Xác nhận nhận đơn
                      </button>
                    )}
                    {po.revokeReason && (
                      <button className="outline" onClick={() => setActive("Yêu cầu hủy & In lại")}>
                        Xử lý yêu cầu hủy
                      </button>
                    )}
                    {po.status === "Acknowledged" && !po.revokeReason && (
                      <button
                        className="primary"
                        style={{ margin: 0, padding: "7px 12px", fontSize: 12 }}
                        disabled={busyPoId === po.id}
                        onClick={() => advanceFactoryStage(po, "InProduction")}
                      >
                        Chuyển sang Đang in
                      </button>
                    )}
                    {po.status === "InProduction" && (
                      <button
                        className="approve-button"
                        style={{ minHeight: 34, padding: "0 12px", fontSize: 12 }}
                        disabled={busyPoId === po.id}
                        onClick={() => advanceFactoryStage(po, "Packed")}
                      >
                        Hoàn tất đóng gói
                      </button>
                    )}
                    {(po.status === "Packed" || po.status === "Revoked" || po.status === "FailedFinal") && (
                      <span style={{ fontSize: 12, color: "var(--color-text-tertiary)" }}>
                        Đã hoàn tất khâu xưởng
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <PaginationBar
              page={queuePage}
              totalItems={filteredQueue.length}
              pageSize={8}
              onPageChange={setQueuePage}
              itemLabel="lệnh sản xuất"
            />
          </section>
        </>
      )}

      {active === "Yêu cầu hủy & In lại" && (
        <div className="dashboard-grid admin-content">
          <section className="admin-surface admin-data-section" style={{ margin: 0 }}>
            <div className="admin-section-head">
              <div>
                <p>Kiểm tra điều kiện hủy theo tiến độ chuyền</p>
                <h2>Yêu cầu hủy đang chờ ({revokeCandidates.length})</h2>
              </div>
            </div>
            <div style={{ padding: 18, display: "grid", gap: 12 }}>
              {revokeCandidates.length === 0 && !loadError && <p>Không có yêu cầu hủy đang chờ xử lý.</p>}
              {revokeCandidates.slice((currentCancelPage - 1) * 8, currentCancelPage * 8).map((po) => (
                <div key={po.apiProductionOrderId} className="p3-preflight-card">
                  <b>{po.id} · {cleanPartnerName(po.partnerName)}</b>
                  <p style={{ overflowWrap: "anywhere" }}>Lý do hủy: {po.revokeReason}</p>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <button className="outline" disabled={!!busyPoId || !backendOnline}
                      onClick={() => handleFactoryRevokeDecision(po, true)}>
                      Chấp nhận hủy trước khi in
                    </button>
                    <button className="reject-button" disabled={!!busyPoId || !backendOnline}
                      onClick={() => handleFactoryRevokeDecision(po, false)}>
                      Xác nhận đã bắt đầu in và từ chối hủy
                    </button>
                  </div>
                </div>
              ))}
              <PaginationBar page={currentCancelPage} totalItems={revokeCandidates.length}
                pageSize={8} onPageChange={setCancelPage} itemLabel="yêu cầu" />
            </div>
          </section>

          <section className="admin-surface admin-data-section" style={{ margin: 0 }}>
            <div className="admin-section-head">
              <div>
                <p>Đơn cần sản xuất bù</p>
                <h2>Danh sách yêu cầu in lại ({reprintQueue.length})</h2>
              </div>
            </div>
            <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
              {reprintQueue.length === 0 ? (
                <p style={{ color: "var(--color-text-secondary)", fontSize: 13 }}>
                  Hiện chưa có lệnh in lại mới nào.
                </p>
              ) : (
                reprintQueue.map((r) => (
                  <div key={r.id} className="p3-preflight-card">
                    <b>
                      {r.code} - Đơn {r.orderId}
                    </b>
                    <small style={{ display: "block", color: "var(--color-text-secondary)", marginTop: 4 }}>
                      {r.itemName} - Lý do: {r.reason}
                    </small>
                    <small style={{ display: "block", color: "var(--brand-primary-ink)", marginTop: 4, fontWeight: 700 }}>
                      Trạng thái: {r.status}
                    </small>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {active === "Đối soát thu nhập" && (!backendOnline || !earnings ? (
        <p role="status">Chưa có dữ liệu sổ cái. Hãy kết nối máy chủ và đồng bộ lại.</p>
      ) : (
        <>
          <div className="metric-grid tc-kpi-3">
            <div><span>Tiền phôi & công in đã ghi sổ</span><b>{formatPrice(grossEarnings)}</b></div>
            <div><span>Cấn trừ lỗi xưởng</span><b>{formatPrice(defectDeduction)}</b></div>
            <div className="accent"><span>Chênh lệch sau cấn trừ</span><b>{formatPrice(netEarnings)}</b></div>
          </div>
          <section className="admin-surface admin-data-section">
            <div className="admin-section-head">
              <div>
                <h2>Bảng kê công in theo đơn hàng</h2>
                <p>Toàn bộ thời gian · Không tính lệnh đã thu hồi hoặc thất bại.</p>
              </div>
            </div>
            <div className="admin-table-wrap">
              <div className="admin-order-row admin-table-head" style={{ gridTemplateColumns: "1.2fr 1.5fr 1fr 1fr 1fr" }}>
                <span>Đơn hàng</span><span>Xưởng in</span><span>Tiền công</span><span>Cấn trừ</span><span>Còn lại</span>
              </div>
              {ledger.length === 0 && <p>Chưa có bút toán công in hoặc cấn trừ.</p>}
              {ledger.slice((earningsPage - 1) * 10, earningsPage * 10).map((row) => (
                <div key={row.production_order_id} className="admin-order-row"
                  style={{ gridTemplateColumns: "1.2fr 1.5fr 1fr 1fr 1fr" }}>
                  <b>{row.order_code}{row.is_reprint && <small>In lại · {row.production_order_id.slice(0, 8)}</small>}</b>
                  <span>{row.partner_name}</span>
                  <span>{formatPrice(Number(row.gross))}</span>
                  <span>{formatPrice(Number(row.deduction))}</span>
                  <b>{formatPrice(Number(row.gross) - Number(row.deduction))}</b>
                </div>
              ))}
            </div>
            <PaginationBar page={earningsPage} totalItems={ledger.length} pageSize={10}
              onPageChange={setEarningsPage} itemLabel="lệnh sản xuất" />
          </section>
        </>
      ))}
    </DashboardShell>
  );
}
