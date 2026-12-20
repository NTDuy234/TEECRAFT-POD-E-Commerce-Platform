import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import {
  PRODUCTION_ORDER_STATUSES,
  type PartnerConfig,
  type ProductionOrder,
  type ProductionOrderStatus,
  type WebhookLog,
} from "../../../domain/fulfillment";
import type { StoreOrder } from "../../../domain/order";
import { Icon } from "../../../components/ui/Icon";
import { PaginationBar } from "../../../components/ui/PaginationBar";
import { cleanPartnerName } from "../../../utils/display";
import {
  advanceProductionOrderApi,
  fetchProductionPrintFilesApi,
  retryProductionOrderApi,
  revokeOrderViaApi,
} from "../../../services/api.client";
import {
  buildOutboundLog,
  buildPartnerEndpoint,
  formatNowTimestamp,
  mapProductionStatusToStoreStatus,
} from "../../fulfillment";

const STATUS_DISPLAY: Record<ProductionOrderStatus, string> = {
  Pending: "Chờ gửi xưởng",
  Sending: "Đang gửi xưởng",
  Acknowledged: "Xưởng đã nhận",
  Retrying: "Đang thử gửi lại",
  FailedFinal: "Gửi xưởng thất bại",
  InProduction: "Đang sản xuất",
  Packed: "Đã đóng gói",
  Revoked: "Đã thu hồi",
};

export function P3ProductionPanel({
  productionOrders,
  setProductionOrders,
  partners,
  webhookLogs,
  setWebhookLogs,
  setOrders,
  onOpenReconcile,
  demoMode,
  setDemoMode,
  backendOnline = false,
  onRefreshProduction,
}: {
  productionOrders: ProductionOrder[];
  setProductionOrders: Dispatch<SetStateAction<ProductionOrder[]>>;
  partners: PartnerConfig[];
  webhookLogs: WebhookLog[];
  setWebhookLogs: Dispatch<SetStateAction<WebhookLog[]>>;
  setOrders: Dispatch<SetStateAction<StoreOrder[]>>;
  onOpenReconcile: (poId: string) => void;
  demoMode: boolean;
  setDemoMode: Dispatch<SetStateAction<boolean>>;
  backendOnline?: boolean;
  onRefreshProduction?: () => Promise<void>;
}) {
  const [statusFilter, setStatusFilter] = useState<"ALL" | ProductionOrderStatus>("ALL");
  const [partnerFilter, setPartnerFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [alertFilter, setAlertFilter] = useState<"NONE" | "FAILED_FINAL" | "TAKEDOWN" | "LATE_REVOKED">(
    "NONE",
  );
  const [selectedPoId, setSelectedPoId] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionNotice, setActionNotice] = useState("");
  const [printFileLinks, setPrintFileLinks] = useState<
    Record<string, Array<{ title: string; url: string; printArea: string }>>
  >({});

  const selectedPo =
    productionOrders.find((p) => (p.apiProductionOrderId || p.id) === selectedPoId) || null;

  useEffect(() => {
    if (!backendOnline || !selectedPo?.apiProductionOrderId) return;
    let cancelled = false;
    void fetchProductionPrintFilesApi(selectedPo.apiProductionOrderId)
      .then((res) => {
        if (!cancelled) {
          setPrintFileLinks((prev) => ({
            ...prev,
            [selectedPo.apiProductionOrderId!]: res.files.map((f) => ({
              title: `${f.title} (${f.printArea})`,
              url: f.url,
              printArea: f.printArea,
            })),
          }));
        }
      })
      .catch(() => {
        // Fallback smoothly if print file URL cannot be signed yet
      });
    return () => {
      cancelled = true;
    };
  }, [backendOnline, selectedPo?.apiProductionOrderId]);

  const failedFinalCount = productionOrders.filter((p) => p.status === "FailedFinal").length;
  const takenDownOrConflictCount = productionOrders.filter(
    (p) => p.takenDownImpact || p.revokeConflict409,
  ).length;
  const lateRevokedCount = productionOrders.filter((p) => p.lateCallbackBlocked).length;
  const showAlerts = failedFinalCount > 0 || takenDownOrConflictCount > 0 || lateRevokedCount > 0;

  const filtered = productionOrders.filter((po) => {
    const matchSearch =
      !search.trim() ||
      po.id.toLowerCase().includes(search.toLowerCase()) ||
      po.orderId.toLowerCase().includes(search.toLowerCase()) ||
      po.partnerOrderId.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === "ALL" || po.status === statusFilter;
    const matchPartner = partnerFilter === "ALL" || po.partnerName === partnerFilter;
    const matchAlert =
      alertFilter === "NONE" ||
      (alertFilter === "FAILED_FINAL" && po.status === "FailedFinal") ||
      (alertFilter === "TAKEDOWN" && Boolean(po.takenDownImpact || po.revokeConflict409)) ||
      (alertFilter === "LATE_REVOKED" && Boolean(po.lateCallbackBlocked));
    return matchSearch && matchStatus && matchPartner && matchAlert;
  });

  const syncStoreOrderStatus = (orderId: string, nextPoStatus: ProductionOrderStatus) => {
    const mapped = mapProductionStatusToStoreStatus(nextPoStatus);
    if (!mapped) return;
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: mapped } : o)));
  };

  const handleDispatchToPartner = async (po: ProductionOrder, forceTimeout = false) => {
    setActionError("");
    setActionNotice("");
    if (backendOnline && !forceTimeout && po.apiProductionOrderId && !actionBusy) {
      setActionBusy(true);
      try {
        if (po.status === "Retrying") {
          await retryProductionOrderApi(
            po.apiProductionOrderId,
            "Quản trị viên gửi lại đơn sản xuất sang xưởng in.",
          );
        } else {
          await advanceProductionOrderApi(po.apiProductionOrderId, {
            status: "Acknowledged",
            note: "Ops xác nhận gửi đơn & xưởng tiếp nhận sản xuất.",
          });
        }
        setActionNotice(`Đã đồng bộ đơn sản xuất ${po.id} sang xưởng.`);
        await onRefreshProduction?.();
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "Không thể gửi đơn sang xưởng.");
      } finally {
        setActionBusy(false);
      }
      return;
    }

    const partner = partners.find((p) => p.id === po.partnerId) || partners[0];
    const ts = formatNowTimestamp();

    if (forceTimeout) {
      const nextAttempts = Math.min(po.attemptCount + 1, 4);
      const isFinal = nextAttempts >= 4;
      const nextStatus: ProductionOrderStatus = isFinal ? "FailedFinal" : "Retrying";
      const log = buildOutboundLog({
        logs: webhookLogs,
        po,
        partner,
        event: "CREATE_PRODUCTION_ORDER",
        kind: "create",
        httpStatus: "504 Gateway Timeout",
        status: isFinal ? "Failed" : "PendingRetry",
        latencyMs: 15000,
        responseObj: {
          error: "upstream_timeout_15s",
          attempt_no: nextAttempts,
          max_attempts: 4,
        },
      });
      setWebhookLogs((prev) => [log, ...prev]);
      setProductionOrders((prev) =>
        prev.map((item) =>
          item.id === po.id
            ? {
                ...item,
                status: nextStatus,
                attemptCount: nextAttempts,
                lastError: isFinal
                  ? "Hết 4 lần thử (1 lần đầu + 3 lần thử lại cách nhau 5 phút, timeout 15 giây). Cần đối soát trước khi gửi lại."
                  : `Quá hạn phản hồi 15 giây (lần ${nextAttempts}/4) — Tự động thử lại sau 5 phút.`,
                updatedAt: ts,
                history: [
                  ...item.history,
                  {
                    id: `PSH-${Date.now()}`,
                    fromStatus: item.status,
                    toStatus: nextStatus,
                    actor: "Tiến trình gửi đơn tự động",
                    source: "Outbound Worker",
                    note: isFinal
                      ? "Đủ 4/4 lần thử -> chuyển FailedFinal, chờ đối soát trạng thái xưởng."
                      : `Quá hạn 15 giây -> chuyển Retrying (lần ${nextAttempts}/4).`,
                    timestamp: ts,
                  },
                ],
              }
            : item,
        ),
      );
      return;
    }

    const newPartnerOrderId = `${partner.code.slice(0, 2)}-${Date.now().toString().slice(-6)}`;
    const log = buildOutboundLog({
      logs: webhookLogs,
      po,
      partner,
      event: "CREATE_PRODUCTION_ORDER",
      kind: "create",
      httpStatus: "201 Created",
      status: "Success",
      latencyMs: 224,
      responseObj: { success: true, partner_order_id: newPartnerOrderId },
    });
    setWebhookLogs((prev) => [log, ...prev]);
    setProductionOrders((prev) =>
      prev.map((item) =>
        item.id === po.id
          ? {
              ...item,
              status: "Acknowledged",
              partnerOrderId: newPartnerOrderId,
              attemptCount: item.attemptCount + 1,
              lastError: undefined,
              updatedAt: ts,
              history: [
                ...item.history,
                {
                  id: `PSH-ACK-${Date.now()}`,
                  fromStatus: item.status,
                  toStatus: "Acknowledged",
                  actor: partner.name,
                  source: "Outbound Worker",
                  note: `Xưởng đã tiếp nhận đơn (${newPartnerOrderId}) tại ${buildPartnerEndpoint(partner, "create")}.`,
                  timestamp: ts,
                },
              ],
            }
          : item,
      ),
    );
    syncStoreOrderStatus(po.orderId, "Acknowledged");
  };

  const handleSimulateInboundCallback = async (
    po: ProductionOrder,
    targetStatus: "InProduction" | "Packed",
  ) => {
    setActionError("");
    setActionNotice("");
    if (backendOnline && po.apiProductionOrderId && po.status !== "Revoked" && !actionBusy) {
      setActionBusy(true);
      try {
        await advanceProductionOrderApi(po.apiProductionOrderId, { status: targetStatus });
        setActionNotice(`Đã cập nhật trạng thái ${po.id} -> ${targetStatus} qua HMAC Webhook.`);
        await onRefreshProduction?.();
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "Không thể cập nhật trạng thái xưởng.");
      } finally {
        setActionBusy(false);
      }
      return;
    }

    const partner = partners.find((p) => p.id === po.partnerId) || partners[0];
    const ts = formatNowTimestamp();
    const evtId = `evt_${partner.code.toLowerCase()}_${Date.now().toString().slice(-6)}`;

    // Guard: if order is already Revoked, never overwrite status!
    if (po.status === "Revoked") {
      const blockedLog: WebhookLog = {
        id: Math.max(...webhookLogs.map((l) => l.id), 0) + 1,
        direction: "INBOUND",
        orderId: po.orderId,
        productionOrderId: po.id,
        partnerId: partner.id,
        partnerName: partner.name,
        eventId: evtId,
        idempotencyKey: po.idempotencyKey,
        attemptNo: 1,
        event: `partner.status.${targetStatus.toLowerCase()}`,
        endpoint: "POST /api/partner/callback",
        httpStatus: "200 OK (Blocked Late Callback)",
        status: "Success",
        latencyMs: 18,
        hmacValid: true,
        timestampSkewSec: 4,
        time: ts,
        headersJson: JSON.stringify({ "X-Event-Id": evtId, "X-Signature": "sha256=verified" }, null, 2),
        payload: JSON.stringify({ production_order_id: po.id, status: targetStatus }, null, 2),
        response: JSON.stringify(
          { accepted: true, note: "Đơn đã Revoked trước đó — chặn ghi đè trạng thái" },
          null,
          2,
        ),
      };
      setWebhookLogs((prev) => [blockedLog, ...prev]);
      setProductionOrders((prev) =>
        prev.map((item) =>
          item.id === po.id
            ? {
                ...item,
                lateCallbackBlocked: true,
                updatedAt: ts,
                history: [
                  ...item.history,
                  {
                    id: `PSH-LATE-${Date.now()}`,
                    fromStatus: "Revoked",
                    toStatus: "Revoked",
                    actor: "POST /api/partner/callback",
                    source: "Inbound Callback",
                    note: `Nhận phản hồi muộn (${targetStatus}) sau khi đã Revoked -> giữ nguyên Revoked, không ghi đè.`,
                    timestamp: ts,
                  },
                ],
              }
            : item,
        ),
      );
      return;
    }

    const inboundLog: WebhookLog = {
      id: Math.max(...webhookLogs.map((l) => l.id), 0) + 1,
      direction: "INBOUND",
      orderId: po.orderId,
      productionOrderId: po.id,
      partnerId: partner.id,
      partnerName: partner.name,
      eventId: evtId,
      idempotencyKey: po.idempotencyKey,
      attemptNo: 1,
      event:
        targetStatus === "InProduction"
          ? "partner.status.in_production"
          : "partner.status.packed",
      endpoint: "POST /api/partner/callback",
      httpStatus: "200 OK",
      status: "Success",
      latencyMs: 96,
      hmacValid: true,
      timestampSkewSec: 3,
      time: ts,
      headersJson: JSON.stringify(
        {
          "X-Event-Id": evtId,
          "X-Timestamp": String(Math.floor(Date.now() / 1000)),
          "X-Signature": "sha256=valid_hmac_verified",
        },
        null,
        2,
      ),
      payload: JSON.stringify(
        {
          event_id: evtId,
          production_order_id: po.id,
          partner_order_id: po.partnerOrderId,
          status: targetStatus,
        },
        null,
        2,
      ),
      response: JSON.stringify({ accepted: true, status: targetStatus }, null, 2),
    };

    setWebhookLogs((prev) => [inboundLog, ...prev]);
    setProductionOrders((prev) =>
      prev.map((item) =>
        item.id === po.id
          ? {
              ...item,
              status: targetStatus,
              isDelayed: false,
              updatedAt: ts,
              history: [
                ...item.history,
                {
                  id: `PSH-CB-${Date.now()}`,
                  fromStatus: item.status,
                  toStatus: targetStatus,
                  actor: "POST /api/partner/callback",
                  source: "Inbound Callback",
                  note:
                    targetStatus === "Packed"
                      ? "Xưởng đã đóng gói xong (Packed) — bàn giao sang bộ phận Giao vận."
                      : "Xưởng đã đưa phôi áo vào dây chuyền in (InProduction).",
                  timestamp: ts,
                },
              ],
            }
          : item,
      ),
    );
    syncStoreOrderStatus(po.orderId, targetStatus);
  };

  const handleRevokeOrder = async (po: ProductionOrder) => {
    setActionError("");
    setActionNotice("");
    if (backendOnline && po.apiOrderId && !actionBusy) {
      setActionBusy(true);
      try {
        await revokeOrderViaApi(po.apiOrderId, "OPS_REVOKE_2PHASE");
        setActionNotice(`Đã thu hồi 2 pha đơn ${po.orderId} và cập nhật hoàn tiền.`);
        await onRefreshProduction?.();
      } catch (err) {
        setActionError(
          err instanceof Error
            ? err.message
            : "Xưởng báo đang in (409) — không thể thu hồi trực tiếp, cần xử lý tại Hậu mãi.",
        );
      } finally {
        setActionBusy(false);
      }
      return;
    }

    const partner = partners.find((p) => p.id === po.partnerId) || partners[0];
    const ts = formatNowTimestamp();

    if (po.status === "Pending" || po.status === "Acknowledged") {
      const log = buildOutboundLog({
        logs: webhookLogs,
        po,
        partner,
        event: "REVOKE_ORDER",
        kind: "revoke",
        httpStatus: "200 OK",
        status: "Success",
        latencyMs: 162,
        responseObj: { revoked: true, production_order_id: po.id },
      });
      setWebhookLogs((prev) => [log, ...prev]);
      setProductionOrders((prev) =>
        prev.map((item) =>
          item.id === po.id
            ? {
                ...item,
                status: "Revoked",
                updatedAt: ts,
                history: [
                  ...item.history,
                  {
                    id: `PSH-REV-${Date.now()}`,
                    fromStatus: item.status,
                    toStatus: "Revoked",
                    actor: partner.name,
                    source: "Admin Reconciliation",
                    note: "Thu hồi thành công (200 OK) -> chuyển Revoked & báo hủy đơn hàng sang bộ phận Đơn hàng.",
                    timestamp: ts,
                  },
                ],
              }
            : item,
        ),
      );
      syncStoreOrderStatus(po.orderId, "Revoked");
      return;
    }

    if (po.status === "InProduction") {
      const log = buildOutboundLog({
        logs: webhookLogs,
        po,
        partner,
        event: "REVOKE_ORDER",
        kind: "revoke",
        httpStatus: "409 Conflict",
        status: "Failed",
        latencyMs: 194,
        responseObj: {
          error: "ALREADY_PRINTING",
          retryable: false,
          note: "Giữ nguyên InProduction, không thử lại lệnh hủy & báo Đơn hàng/Hậu mãi",
        },
      });
      setWebhookLogs((prev) => [log, ...prev]);
      setProductionOrders((prev) =>
        prev.map((item) =>
          item.id === po.id
            ? {
                ...item,
                revokeConflict409: true,
                lastError:
                  "Xưởng báo đang in (409) — không thử lại lệnh hủy, giữ nguyên trạng thái sản xuất & đã thông báo Đơn hàng/Hậu mãi.",
                updatedAt: ts,
                history: [
                  ...item.history,
                  {
                    id: `PSH-409-${Date.now()}`,
                    fromStatus: "InProduction",
                    toStatus: "InProduction",
                    actor: partner.name,
                    source: "Admin Reconciliation",
                    note: "409 Từ chối thu hồi (xưởng đã in) -> giữ nguyên InProduction, không thử lại & báo Đơn hàng/Hậu mãi.",
                    timestamp: ts,
                  },
                ],
              }
            : item,
        ),
      );
    }
  };

  return (
    <>
      <div className="dash-head admin-page-head">
        <div>
          <p>Điều phối sản xuất</p>
          <h1>Quản lý Đơn sản xuất</h1>
          <span>
            Theo dõi quá trình gửi đơn, tiếp nhận, in ấn và đóng gói bàn giao giao vận tại các xưởng
            đối tác.
          </span>
        </div>
        <div className="p3-header-controls">
          <button
            className="outline"
            onClick={() => {
              setStatusFilter("ALL");
              setPartnerFilter("ALL");
              setAlertFilter("NONE");
              setSearch("");
            }}
          >
            Đặt lại bộ lọc
          </button>
        </div>
      </div>

      {showAlerts && (
        <div className="p3-alerts-grid">
          {failedFinalCount > 0 && (
            <button
              className="p3-alert-card"
              onClick={() =>
                setAlertFilter((prev) => (prev === "FAILED_FINAL" ? "NONE" : "FAILED_FINAL"))
              }
            >
              <span className="p3-alert-icon">
                <Icon name="alert" size={18} />
              </span>
              <div>
                <b>{failedFinalCount} đơn lỗi gửi xưởng</b>
                <small>Đã thử tối đa 4 lần. Bấm để lọc và xử lý đối soát.</small>
              </div>
            </button>
          )}
          {takenDownOrConflictCount > 0 && (
            <button
              className="p3-alert-card"
              onClick={() =>
                setAlertFilter((prev) => (prev === "TAKEDOWN" ? "NONE" : "TAKEDOWN"))
              }
            >
              <span className="p3-alert-icon">
                <Icon name="ban" size={18} />
              </span>
              <div>
                <b>{takenDownOrConflictCount} đơn liên quan gỡ mẫu / đang in không thể hủy</b>
                <small>Không thử lại lệnh hủy khi đang in — đã chuyển Đơn hàng & Hậu mãi.</small>
              </div>
            </button>
          )}
          {lateRevokedCount > 0 && (
            <button
              className="p3-alert-card warn"
              onClick={() =>
                setAlertFilter((prev) => (prev === "LATE_REVOKED" ? "NONE" : "LATE_REVOKED"))
              }
            >
              <span className="p3-alert-icon">
                <Icon name="clock" size={18} />
              </span>
              <div>
                <b>{lateRevokedCount} phản hồi muộn sau khi đã thu hồi</b>
                <small>Hệ thống đã chặn ghi đè, giữ nguyên trạng thái đã thu hồi.</small>
              </div>
            </button>
          )}
        </div>
      )}

      {/* Printify 3-Row Order Filter Header (Search -> Status Pills -> Partner Select) */}
      <section className="admin-surface admin-data-section">
        <div className="admin-toolbar tc-pr-search-row">
          <label>
            <Icon name="search" size={16} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm kiếm theo mã đơn sản xuất, mã đơn hàng hoặc tên xưởng in..."
            />
          </label>
          <select value={partnerFilter} onChange={(e) => setPartnerFilter(e.target.value)}>
            <option value="ALL">Tất cả xưởng in</option>
            {partners.map((p) => (
              <option key={p.id} value={p.name}>
                {cleanPartnerName(p.name)}
              </option>
            ))}
          </select>
        </div>

        {/* 8 Exact Statuses Filter Pills (Printify #5A5B47 active pill style) */}
        <div className="p3-subtabs tc-pr-subtabs" style={{ padding: "10px 18px 14px", margin: 0 }}>
          <button
            className={statusFilter === "ALL" ? "active" : ""}
            onClick={() => {
              setStatusFilter("ALL");
              setPage(1);
            }}
          >
            Tất cả ({productionOrders.length})
          </button>
          {PRODUCTION_ORDER_STATUSES.map((st) => (
            <button
              key={st}
              className={statusFilter === st ? "active" : ""}
              onClick={() => {
                setStatusFilter(st);
                setPage(1);
              }}
            >
              {STATUS_DISPLAY[st]} ({productionOrders.filter((po) => po.status === st).length})
            </button>
          ))}
        </div>

        <div className="admin-table-wrap">
          <div className="p3-po-row head">
            <span>Mã đơn SX / Đơn</span>
            <span>Sản phẩm</span>
            <span>Xưởng in</span>
            <span>Trạng thái</span>
            <span>Lần gửi</span>
            <span>Cập nhật</span>
            <span>Thao tác</span>
          </div>

          {filtered.slice((page - 1) * 10, page * 10).map((po) => (
            <div className="p3-po-row" key={po.apiProductionOrderId || po.id}>
              <div>
                <b>{po.id}</b>
                <small style={{ display: "block", color: "var(--color-text-tertiary)" }}>
                  Đơn hàng: {po.orderId}
                </small>
              </div>
              <div className="p3-po-item-cell">
                <img src={po.items[0]?.image} alt={po.items[0]?.productName} />
                <div>
                  <b>
                    {po.items[0]?.productName}
                    {po.items.length > 1 ? ` (+${po.items.length - 1} mẫu)` : ""}
                  </b>
                  <small style={{ display: "block", color: "var(--color-text-secondary)" }}>
                    {po.items[0]?.color} / {po.items[0]?.size} - Tổng SL{" "}
                    {po.items.reduce((s, it) => s + (it.quantity || 1), 0)}
                  </small>
                </div>
              </div>
              <div>
                <b>{cleanPartnerName(po.partnerName)}</b>
                <small style={{ display: "block", color: "var(--color-text-tertiary)" }}>
                  Mã xưởng: {po.partnerOrderId}
                </small>
              </div>
              <div>
                <i className={`p3-badge ${po.status.toLowerCase()}`}>
                  {STATUS_DISPLAY[po.status]}
                </i>
              </div>
              <span>
                {po.attemptCount}/{po.maxAttempts}
              </span>
              <span style={{ color: "var(--color-text-tertiary)" }}>{po.updatedAt}</span>
              <div style={{ display: "flex", gap: "6px" }}>
                <button
                  className="outline"
                  onClick={() => setSelectedPoId(po.apiProductionOrderId || po.id)}
                >
                  Chi tiết
                </button>
                {po.status === "FailedFinal" && (
                  <button className="reject-button" onClick={() => onOpenReconcile(po.id)}>
                    Xử lý lỗi
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
        <PaginationBar
          page={page}
          totalItems={filtered.length}
          pageSize={10}
          onPageChange={setPage}
          itemLabel="lệnh sản xuất"
        />
      </section>

      {/* Slide-over Detail Drawer */}
      {selectedPo && (
        <div className="p3-drawer-backdrop" onClick={() => setSelectedPoId(null)}>
          <aside className="p3-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="p3-drawer-head">
              <div>
                <p className="page-kicker">Chi tiết đơn sản xuất</p>
                <h2 style={{ margin: "4px 0" }}>
                  {selectedPo.id} - Đơn {selectedPo.orderId}
                </h2>
                <i className={`p3-badge ${selectedPo.status.toLowerCase()}`}>
                  {STATUS_DISPLAY[selectedPo.status]}
                </i>
              </div>
              <button className="icon-button" onClick={() => setSelectedPoId(null)}>
                <Icon name="close" />
              </button>
            </div>

            <div>
              <b style={{ fontSize: "12px", display: "block", marginBottom: "8px" }}>
                Tiến trình 8 bước xử lý sản xuất tại xưởng
              </b>
              <div className="p3-stepper">
                {PRODUCTION_ORDER_STATUSES.map((st) => (
                  <span
                    key={st}
                    className={`p3-step-chip ${selectedPo.status === st ? "current" : ""}`}
                  >
                    {STATUS_DISPLAY[st]}
                  </span>
                ))}
              </div>
            </div>

            <div className="p3-preflight-card">
              <b style={{ fontSize: "13px" }}>Thông tin đồng bộ & Thử lại tự động</b>
              <div className="p3-preflight-grid">
                <span>
                  Xưởng in: <b>{cleanPartnerName(selectedPo.partnerName)}</b>
                </span>
                <span>
                  Mã đơn xưởng: <b>{selectedPo.partnerOrderId}</b>
                </span>
                <span>
                  Lần gửi: <b>{selectedPo.attemptCount}/4</b> (1 đầu + 3 thử lại × 5 phút)
                </span>
                <span>
                  Giới hạn chờ: <b>15 giây / lần</b>Link file in 24 giờ
                </span>
              </div>
              {backendOnline &&
                selectedPo.apiProductionOrderId &&
                (printFileLinks[selectedPo.apiProductionOrderId] || []).length > 0 && (
                  <div style={{ marginTop: "8px", display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    {printFileLinks[selectedPo.apiProductionOrderId].map((pf, idx) => (
                      <a
                        key={`${pf.printArea}-${idx}-${pf.url}`}
                        href={pf.url}
                        target="_blank"
                        rel="noreferrer"
                        className="outline"
                        style={{ padding: "5px 10px", fontSize: "12px", textDecoration: "none" }}
                      >
                        Mở file in 24h ({pf.printArea})
                      </a>
                    ))}
                  </div>
                )}
            </div>

            {actionError && (
              <div className="p3-conflict-box">
                <b>Thông báo API:</b> {actionError}
              </div>
            )}
            {actionNotice && (
              <div
                className="p3-preflight-card"
                style={{ background: "var(--color-success-bg)", color: "var(--color-success)" }}
              >
                <b>{actionNotice}</b>
              </div>
            )}

            {selectedPo.lastError && (
              <div className="p3-conflict-box">
                <b>Thông báo xử lý:</b> {selectedPo.lastError}
                <br />
                <small>
                  Lưu ý ranh giới trách nhiệm: Bộ phận sản xuất không tự ý hoàn tiền cho khách hàng;
                  quyền hoàn tiền thuộc bộ phận Đơn hàng & Hậu mãi.
                </small>
              </div>
            )}

            <div className="p3-protocol-box">
              <b style={{ fontSize: "13px", display: "block", marginBottom: "6px" }}>
                Thao tác điều phối &amp; Thu hồi đơn
              </b>
              <div className="p3-protocol-actions">
                {(selectedPo.status === "Pending" || selectedPo.status === "Retrying") && (
                  <button
                    className="approve-button"
                    disabled={actionBusy}
                    onClick={() => void handleDispatchToPartner(selectedPo, false)}
                  >
                    Gửi đơn sang xưởng
                  </button>
                )}
                {backendOnline && selectedPo.status === "Acknowledged" && (
                  <button
                    className="approve-button"
                    disabled={actionBusy}
                    onClick={() => void handleSimulateInboundCallback(selectedPo, "InProduction")}
                  >
                    Cập nhật Đang in
                  </button>
                )}
                {backendOnline && selectedPo.status === "InProduction" && (
                  <button
                    className="approve-button"
                    disabled={actionBusy}
                    onClick={() => void handleSimulateInboundCallback(selectedPo, "Packed")}
                  >
                    Cập nhật Đã đóng gói
                  </button>
                )}
                {(selectedPo.status === "Pending" ||
                  selectedPo.status === "Acknowledged" ||
                  selectedPo.status === "InProduction") && (
                  <button
                    className="reject-button"
                    disabled={actionBusy}
                    onClick={() => void handleRevokeOrder(selectedPo)}
                  >
                    <Icon name="ban" size={14} /> Yêu cầu thu hồi đơn
                  </button>
                )}
                {selectedPo.status === "FailedFinal" && (
                  <button
                    className="primary"
                    onClick={() => {
                      const id = selectedPo.id;
                      setSelectedPoId(null);
                      onOpenReconcile(id);
                    }}
                  >
                    Đối soát & Chuyển xưởng dự phòng
                  </button>
                )}
              </div>

              {demoMode && (
                <div className="p3-demo-box">
                  <b>Bảng mô phỏng demo (chỉ hiện khi bật Chế độ mô phỏng demo)</b>
                  <div className="p3-protocol-actions" style={{ marginTop: "6px" }}>
                    {(selectedPo.status === "Pending" || selectedPo.status === "Retrying") && (
                      <button
                        className="outline"
                        onClick={() => void handleDispatchToPartner(selectedPo, true)}
                      >
                        Mô phỏng Timeout 15s (tăng lần thử → FailedFinal)
                      </button>
                    )}
                    {selectedPo.status === "Acknowledged" && (
                      <button
                        className="outline"
                        onClick={() => void handleSimulateInboundCallback(selectedPo, "InProduction")}
                      >
                        Giả lập Xưởng báo Đang in (InProduction)
                      </button>
                    )}
                    {selectedPo.status === "InProduction" && (
                      <button
                        className="outline"
                        onClick={() => void handleSimulateInboundCallback(selectedPo, "Packed")}
                      >
                        Giả lập Xưởng báo Đã đóng gói (Packed)
                      </button>
                    )}
                    {selectedPo.status === "Revoked" && (
                      <button
                        className="outline"
                        onClick={() => void handleSimulateInboundCallback(selectedPo, "InProduction")}
                      >
                        Giả lập Callback muộn sau khi Revoked (chặn ghi đè)
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "10px",
                }}
              >
                <b style={{ fontSize: "13px" }}>Lịch sử trạng thái đơn sản xuất</b>
                <span className="p3-lock-pill">
                  <Icon name="lock" size={12} /> Chỉ đọc
                </span>
              </div>
              <div className="p3-history-list">
                {selectedPo.history.map((h) => (
                  <div className="p3-history-item" key={h.id}>
                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      <b>
                        {h.fromStatus} → {h.toStatus}
                      </b>
                      <span style={{ color: "var(--color-text-tertiary)", fontSize: "11px" }}>
                        {h.timestamp}
                      </span>
                    </div>
                    <div style={{ color: "var(--color-text-secondary)", marginTop: "2px" }}>
                      {h.note}
                    </div>
                    {h.reconciliationEvidence && (
                      <div style={{ color: "var(--color-success)", marginTop: "2px" }}>
                        Ghi chú đối soát: {h.reconciliationEvidence}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
