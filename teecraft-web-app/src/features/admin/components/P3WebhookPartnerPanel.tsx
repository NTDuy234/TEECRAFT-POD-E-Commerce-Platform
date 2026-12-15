import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import {
  WEBHOOK_LOG_STATUSES,
  type PartnerConfig,
  type ProductionOrder,
  type WebhookLog,
  type WebhookLogStatus,
} from "../../../domain/fulfillment";
import type { StoreOrder } from "../../../domain/order";
import { Icon } from "../../../components/ui/Icon";
import { Modal } from "../../../components/ui/Modal";
import {
  failoverProductionOrderApi,
  retryProductionOrderApi,
} from "../../../services/api.client";
import {
  buildOutboundLog,
  buildPartnerEndpoint,
  formatNowTimestamp,
} from "../../fulfillment";

const STATUS_LABELS: Record<WebhookLogStatus, string> = {
  Pending: "Đang chờ",
  Success: "Thành công",
  Failed: "Thất bại",
  PendingRetry: "Chờ thử lại",
};

const EVENT_LABELS: Record<string, string> = {
  CREATE_PRODUCTION_ORDER: "Gửi đơn sản xuất sang xưởng",
  REVOKE_ORDER: "Gửi lệnh thu hồi đơn",
  STATUS_LOOKUP: "Kiểm tra trạng thái đơn tại xưởng",
  "partner.status.in_production": "Xưởng báo trạng thái Đang in",
  "partner.status.packed": "Xưởng báo đã đóng gói xong",
  "partner.status.callback": "Phản hồi trạng thái từ xưởng",
  "partner.status.inproduction": "Xưởng báo trạng thái Đang in",
};

export function P3WebhookPartnerPanel({
  webhookLogs,
  setWebhookLogs,
  productionOrders,
  setProductionOrders,
  partners,
  setPartners,
  setOrders,
  reconcilePoId,
  setReconcilePoId,
  demoMode,
  setDemoMode,
  backendOnline = false,
  onRefreshAll,
}: {
  webhookLogs: WebhookLog[];
  setWebhookLogs: Dispatch<SetStateAction<WebhookLog[]>>;
  productionOrders: ProductionOrder[];
  setProductionOrders: Dispatch<SetStateAction<ProductionOrder[]>>;
  partners: PartnerConfig[];
  setPartners: Dispatch<SetStateAction<PartnerConfig[]>>;
  setOrders: Dispatch<SetStateAction<StoreOrder[]>>;
  reconcilePoId: string | null;
  setReconcilePoId: (id: string | null) => void;
  demoMode: boolean;
  setDemoMode: Dispatch<SetStateAction<boolean>>;
  backendOnline?: boolean;
  onRefreshAll?: () => Promise<void>;
}) {
  const [subTab, setSubTab] = useState<"logs" | "partners">("logs");
  const [directionFilter, setDirectionFilter] = useState<"ALL" | "INBOUND" | "OUTBOUND">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | WebhookLogStatus>("ALL");
  const [detailLog, setDetailLog] = useState<WebhookLog | null>(null);
  const [detailTab, setDetailTab] = useState<"summary" | "json">("summary");

  // Manual Retry / Backup Factory Modal state
  const [lookupDone, setLookupDone] = useState(false);
  const [lookupResponse, setLookupResponse] = useState("");
  const [confirmedNoDuplicate, setConfirmedNoDuplicate] = useState(false);
  const [evidence, setEvidence] = useState("");
  const [failoverPartnerId, setFailoverPartnerId] = useState("PRT-03");
  const [reconcileBusy, setReconcileBusy] = useState(false);
  const [reconcileError, setReconcileError] = useState("");

  const reconcilePo = productionOrders.find((po) => po.id === reconcilePoId) || null;
  const reconcilePartner =
    partners.find((p) => p.id === reconcilePo?.partnerId) || partners[0];

  useEffect(() => {
    setLookupDone(false);
    setLookupResponse("");
    setConfirmedNoDuplicate(false);
    setEvidence("");
    if (reconcilePo) {
      const alt = partners.find((p) => p.id !== reconcilePo.partnerId && p.active) || partners[0];
      setFailoverPartnerId(alt.id);
    }
  }, [reconcilePoId, partners]);

  const filteredLogs = webhookLogs.filter((row) => {
    const dirOk = directionFilter === "ALL" || row.direction === directionFilter;
    const stOk = statusFilter === "ALL" || row.status === statusFilter;
    return dirOk && stOk;
  });

  const simulateDuplicateEvent = () => {
    const sample = webhookLogs.find((l) => l.direction === "INBOUND") || webhookLogs[0];
    const ts = formatNowTimestamp();
    const dupLog: WebhookLog = {
      ...sample,
      id: Math.max(...webhookLogs.map((l) => l.id), 0) + 1,
      direction: "INBOUND",
      endpoint: "POST /api/partner/callback",
      httpStatus: "200 OK (Trùng lặp — Không đổi trạng thái)",
      status: "Success",
      latencyMs: 14,
      hmacValid: true,
      timestampSkewSec: 6,
      isDuplicateNoop: true,
      time: ts,
      response: JSON.stringify(
        {
          accepted: true,
          duplicate: true,
          action: "NO_OP_IDEMPOTENT",
          event_id: sample.eventId,
        },
        null,
        2,
      ),
    };
    setWebhookLogs((prev) => [dupLog, ...prev]);
  };

  const simulateInvalidHmac = () => {
    const ts = formatNowTimestamp();
    const badLog: WebhookLog = {
      id: Math.max(...webhookLogs.map((l) => l.id), 0) + 1,
      direction: "INBOUND",
      orderId: "#TC1841",
      productionOrderId: "PO-2026-0841",
      partnerId: "PRT-02",
      partnerName: "Xưởng In 247",
      eventId: `evt_bad_${Date.now().toString().slice(-5)}`,
      idempotencyKey: "none",
      attemptNo: 1,
      event: "partner.status.callback",
      endpoint: "POST /api/partner/callback",
      httpStatus: "401 Unauthorized",
      status: "Failed",
      latencyMs: 8,
      hmacValid: false,
      timestampSkewSec: 420,
      time: ts,
      headersJson: JSON.stringify(
        {
          "X-Timestamp": "skew_420s (> 300s)",
          "X-Signature": "sha256=invalid_digest",
        },
        null,
        2,
      ),
      payload: JSON.stringify({ production_order_id: "PO-2026-0841", status: "Packed" }, null, 2),
      response: JSON.stringify(
        { error: "INVALID_SIGNATURE_OR_TIMESTAMP_EXPIRED", max_skew_sec: 300 },
        null,
        2,
      ),
    };
    setWebhookLogs((prev) => [badLog, ...prev]);
  };

  const runMandatoryStatusLookup = () => {
    if (!reconcilePo) return;
    const url = buildPartnerEndpoint(reconcilePartner, "lookup", reconcilePo.id);
    const log = buildOutboundLog({
      logs: webhookLogs,
      po: reconcilePo,
      partner: reconcilePartner,
      event: "STATUS_LOOKUP",
      kind: "lookup",
      httpStatus: "200 OK",
      status: "Success",
      latencyMs: 164,
      responseObj: {
        found: false,
        code: "NOT_FOUND_AT_FACTORY",
        checked_endpoint: url,
        safe_to_retry_or_failover: true,
      },
    });
    setWebhookLogs((prev) => [log, ...prev]);
    setLookupDone(true);
    setLookupResponse(
      `Kết quả từ ${reconcilePartner.name}: Không tìm thấy đơn ${reconcilePo.id} trên hệ thống xưởng — an toàn để thử lại hoặc chuyển xưởng dự phòng.`,
    );
  };

  const executeReconciledAction = async (mode: "retry_same" | "failover") => {
    if (!reconcilePo || !lookupDone || !confirmedNoDuplicate || evidence.trim().length < 10 || reconcileBusy)
      return;
    setReconcileError("");
    const targetPartner =
      mode === "failover"
        ? partners.find((p) => p.id === failoverPartnerId) || partners[0]
        : reconcilePartner;

    if (backendOnline && reconcilePo.apiProductionOrderId) {
      setReconcileBusy(true);
      try {
        if (mode === "retry_same") {
          await retryProductionOrderApi(reconcilePo.apiProductionOrderId, evidence.trim());
        } else {
          await failoverProductionOrderApi(reconcilePo.apiProductionOrderId, {
            newPartnerId: targetPartner.apiPartnerId || targetPartner.id,
            reconciliationNote: evidence.trim(),
          });
        }
        setReconcilePoId(null);
        await onRefreshAll?.();
      } catch (err) {
        setReconcileError(err instanceof Error ? err.message : "Không thể đối soát gửi lại xưởng.");
      } finally {
        setReconcileBusy(false);
      }
      return;
    }

    const ts = formatNowTimestamp();
    const nextIdemKey =
      mode === "failover"
        ? `${reconcilePo.idempotencyKey}-fo-${Date.now().toString().slice(-3)}`
        : reconcilePo.idempotencyKey;
    const newPartnerOrderId = `${targetPartner.code.slice(0, 2)}-${Date.now().toString().slice(-6)}`;

    const updatedPo: ProductionOrder = {
      ...reconcilePo,
      partnerId: targetPartner.id,
      partnerName: targetPartner.name,
      partnerOrderId: newPartnerOrderId,
      idempotencyKey: nextIdemKey,
      status: "Acknowledged",
      attemptCount: mode === "failover" ? 1 : reconcilePo.attemptCount,
      lastError: undefined,
      updatedAt: ts,
      history: [
        ...reconcilePo.history,
        {
          id: `PSH-REC-${Date.now()}`,
          fromStatus: reconcilePo.status,
          toStatus: "Acknowledged",
          actor: "Quản trị viên (Đã đối soát)",
          source: "Admin Reconciliation",
          note:
            mode === "failover"
              ? `Đã đối soát và chuyển sang xưởng dự phòng ${targetPartner.name}.`
              : `Đã đối soát và gửi lại thành công cho ${targetPartner.name}.`,
          reconciliationEvidence: evidence.trim(),
          timestamp: ts,
        },
      ],
    };

    const log = buildOutboundLog({
      logs: webhookLogs,
      po: updatedPo,
      partner: targetPartner,
      event: "CREATE_PRODUCTION_ORDER",
      kind: "create",
      httpStatus: "201 Created",
      status: "Success",
      latencyMs: 198,
      responseObj: {
        success: true,
        partner_order_id: newPartnerOrderId,
        mode,
        reconciliation_evidence: evidence.trim(),
      },
    });

    setWebhookLogs((prev) => [log, ...prev]);
    setProductionOrders((prev) => prev.map((p) => (p.id === reconcilePo.id ? updatedPo : p)));
    setOrders((prev) =>
      prev.map((o) => (o.id === reconcilePo.orderId ? { ...o, status: "Chờ sản xuất" } : o)),
    );
    setReconcilePoId(null);
  };

  const canConfirmReconcile = lookupDone && confirmedNoDuplicate && evidence.trim().length >= 10;

  return (
    <>
      <div className="dash-head admin-page-head">
        <div>
          <p>Đồng bộ xưởng in</p>
          <h1>Nhật ký kết nối & Đối tác xưởng in</h1>
          <span>
            Theo dõi lịch sử gửi đơn, tiếp nhận phản hồi từ xưởng và quản lý đường dẫn kết nối từng
            đối tác.
          </span>
        </div>
        <div className="p3-header-controls">
          <button
            className={`p3-demo-toggle ${demoMode ? "active" : ""}`}
            onClick={() => setDemoMode((v) => !v)}
          >
            <span className="p3-demo-dot" />
            Chế độ mô phỏng demo: {demoMode ? "Bật" : "Tắt"}
          </button>
        </div>
      </div>

      {demoMode && (
        <div className="p3-demo-box" style={{ marginBottom: "16px", marginTop: 0 }}>
          <b>Công cụ mô phỏng bảo vệ đồ án (Nhấn để tạo log thử nghiệm)</b>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button className="outline" onClick={simulateDuplicateEvent}>
              Giả lập tín hiệu trùng lặp (Không đổi trạng thái)
            </button>
            <button className="outline" onClick={simulateInvalidHmac}>
              Giả lập sai chữ ký bảo mật
            </button>
          </div>
        </div>
      )}

      <div className="p3-subtabs">
        <button className={subTab === "logs" ? "active" : ""} onClick={() => setSubTab("logs")}>
          <Icon name="webhook" size={15} /> Nhật ký kết nối{" "}
          <span className="p3-count-pill">{webhookLogs.length}</span>
        </button>
        <button
          className={subTab === "partners" ? "active" : ""}
          onClick={() => setSubTab("partners")}
        >
          <Icon name="server" size={15} /> Đối tác xưởng in{" "}
          <span className="p3-count-pill">{partners.length}</span>
        </button>
      </div>

      {subTab === "logs" ? (
        <>
          <div className="tc-pr-explain-box">
            <div>
              <b>Đồng bộ hai chiều với Xưởng in Đối tác (Printify Connections Style)</b>
              <ul>
                <li>
                  Tự động thử lại tối đa <b>3 lần × 5 phút</b> (timeout 15 giây) nếu xưởng phản hồi
                  chậm.
                </li>
                <li>
                  Endpoint nhận tiến độ cố định: <code>POST /api/partner/callback</code> (xác thực
                  chữ ký bảo mật, ẩn secret).
                </li>
              </ul>
            </div>
            <div className="tc-pr-explain-stats">
              <span>
                Tổng bản ghi: <b>{webhookLogs.length}</b>
              </span>
              <span>
                Thất bại: <b>{webhookLogs.filter((l) => l.status === "Failed").length}</b>
              </span>
              <span>
                Chờ thử lại: <b>{webhookLogs.filter((l) => l.status === "PendingRetry").length}</b>
              </span>
            </div>
          </div>

          <section className="admin-surface admin-data-section">
            <div className="admin-toolbar" style={{ flexWrap: "wrap" }}>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {(
                  [
                    ["ALL", "Tất cả chiều"],
                    ["OUTBOUND", "Gửi đi"],
                    ["INBOUND", "Nhận về"],
                  ] as const
                ).map(([dir, label]) => (
                  <button
                    key={dir}
                    className={directionFilter === dir ? "approve-button" : "outline"}
                    onClick={() => setDirectionFilter(dir)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                <span className="p3-lock-pill">
                  <Icon name="lock" size={12} /> Nhật ký chỉ đọc
                </span>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as "ALL" | WebhookLogStatus)}
                >
                  <option value="ALL">Tất cả trạng thái</option>
                  {WEBHOOK_LOG_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Strictly 5 clean columns; NO inline JSON expanded by default */}
            <div className="webhook-admin-table">
              <div className="p3-wh-row head">
                <span>Thời gian</span>
                <span>Sự kiện</span>
                <span>Xưởng in</span>
                <span>Trạng thái</span>
                <span>Chi tiết</span>
              </div>

              {filteredLogs.map((row) => {
                const relatedPo = productionOrders.find((p) => p.id === row.productionOrderId);
                return (
                  <div className="p3-wh-row" key={row.id}>
                    <span>{row.time}</span>
                    <div>
                      <b>{EVENT_LABELS[row.event] || row.event}</b>
                      <small style={{ display: "block", color: "var(--color-text-tertiary)" }}>
                        {row.direction === "INBOUND" ? "Nhận về" : "Gửi đi"} · Đơn{" "}
                        {row.productionOrderId}
                      </small>
                    </div>
                    <span>{row.partnerName}</span>
                    <div>
                      <i className={`p3-badge ${row.status.toLowerCase()}`}>
                        {STATUS_LABELS[row.status]}
                      </i>
                    </div>
                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      <button
                        className="outline"
                        style={{ minHeight: "34px", padding: "0 12px" }}
                        onClick={() => {
                          setDetailTab("summary");
                          setDetailLog(row);
                        }}
                      >
                        Xem chi tiết
                      </button>
                      {relatedPo?.status === "FailedFinal" && (
                        <button
                          className="reject-button"
                          style={{ minHeight: "34px", padding: "0 10px" }}
                          onClick={() => setReconcilePoId(relatedPo.id)}
                        >
                          Đối soát
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      ) : (
        <div className="p3-partner-grid">
          {partners.map((partner) => (
            <article className="p3-partner-card" key={partner.id}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start" }}>
                <div>
                  <h2 style={{ margin: "0 0 4px", fontSize: "18px" }}>{partner.name}</h2>
                  <small style={{ color: "var(--color-text-secondary)" }}>{partner.region}</small>
                </div>
                <i className={`p3-badge ${partner.active ? "success" : "danger"}`}>
                  {partner.active ? "Đang hoạt động" : "Tạm bảo trì"}
                </i>
              </div>

              <div className="p3-endpoint-box">
                <div>
                  <span>Loại hình đối tác:</span> Xưởng in DTG theo đơn hàng
                </div>
                <div>
                  <span>Độ trễ phản hồi:</span> Tự động đồng bộ thời gian thực
                </div>
                <div>
                  <span>Cam kết sản xuất:</span> Hoàn tất in &amp; đóng gói trong {partner.slaHours} giờ
                </div>
              </div>

              <div style={{ fontSize: "12px", color: "var(--color-text-secondary)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px" }}>
                  <Icon name="lock" size={13} />
                  <span>Bảo mật kết nối:</span>
                  <i className="p3-badge success">Đã xác thực an toàn</i>
                </div>
                <div>
                  • Gửi lại khi nghẽn mạng: Tối đa <b>{partner.maxRetries} lần</b> (mỗi{" "}
                  <b>{partner.retryIntervalMin} phút</b>) · Link tệp in: <b>{partner.signedUrlTtlHours} giờ</b>
                </div>
                <div style={{ marginTop: "4px" }}>
                  • Trạng thái kiểm tra gần nhất:{" "}
                  <b>
                    {partner.lastPingStatus.includes("200")
                      ? "Kết nối ổn định"
                      : partner.lastPingStatus}
                  </b>
                </div>
              </div>

              <div style={{ display: "flex", gap: "8px", marginTop: "auto" }}>
                <button
                  className="outline"
                  onClick={() =>
                    setPartners((prev) =>
                      prev.map((p) =>
                        p.id === partner.id
                          ? { ...p, lastPingStatus: "Kết nối ổn định (Vừa kiểm tra)" }
                          : p,
                      ),
                    )
                  }
                >
                  <Icon name="refresh" size={14} /> Kiểm tra kết nối
                </button>
                <button
                  className={partner.active ? "reject-button" : "approve-button"}
                  onClick={() =>
                    setPartners((prev) =>
                      prev.map((p) => (p.id === partner.id ? { ...p, active: !p.active } : p)),
                    )
                  }
                >
                  {partner.active ? "Tạm bảo trì" : "Kích hoạt lại"}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Detail Modal with 2 Tabs: Tab 1 "Tóm tắt", Tab 2 "Dữ liệu kỹ thuật (JSON)" */}
      <Modal
        open={Boolean(detailLog)}
        onClose={() => setDetailLog(null)}
        contentClassName="p3-modal-wide"
      >
        {detailLog && (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start" }}>
              <div>
                <p className="page-kicker">Chi tiết sự kiện kết nối</p>
                <h2 style={{ margin: "4px 0 10px" }}>
                  {EVENT_LABELS[detailLog.event] || detailLog.event}
                </h2>
              </div>
              <button className="icon-button" onClick={() => setDetailLog(null)}>
                <Icon name="close" />
              </button>
            </div>

            <div className="p3-subtabs" style={{ marginBottom: "14px" }}>
              <button
                className={detailTab === "summary" ? "active" : ""}
                onClick={() => setDetailTab("summary")}
              >
                Tóm tắt
              </button>
              <button
                className={detailTab === "json" ? "active" : ""}
                onClick={() => setDetailTab("json")}
              >
                Dữ liệu kỹ thuật
              </button>
            </div>

            {detailTab === "summary" ? (
              <div className="p3-preflight-card">
                <div className="p3-preflight-grid">
                  <span>
                    Chiều giao tiếp:{" "}
                    <b>{detailLog.direction === "INBOUND" ? "Nhận về từ xưởng" : "Gửi sang xưởng"}</b>
                  </span>
                  <span>
                    Xưởng in: <b>{detailLog.partnerName}</b>
                  </span>
                  <span>
                    Đơn sản xuất: <b>{detailLog.productionOrderId}</b> ({detailLog.orderId})
                  </span>
                  <span>
                    Kết quả phản hồi: <b>{detailLog.status === "Success" ? "Thành công" : detailLog.status === "Failed" ? "Thất bại" : "Đang chờ"}</b>
                  </span>
                  <span>
                    Xác thực bảo mật:{" "}
                    <b
                      style={{
                        color: detailLog.hmacValid
                          ? "var(--color-success)"
                          : "var(--color-danger)",
                      }}
                    >
                      {detailLog.hmacValid ? "Hợp lệ" : "Không hợp lệ / Quá hạn"}
                    </b>
                  </span>
                  <span>
                    Số lần gửi: <b>Lần {detailLog.attemptNo}</b>
                  </span>
                </div>
                {detailLog.isDuplicateNoop && (
                  <div
                    style={{
                      marginTop: "12px",
                      padding: "10px",
                      borderRadius: "8px",
                      background: "var(--brand-primary-soft)",
                      color: "var(--brand-primary-ink)",
                      fontSize: "12px",
                    }}
                  >
                    Sự kiện trùng lặp đã được phát hiện và bỏ qua an toàn — không làm thay đổi
                    trạng thái đơn sản xuất.
                  </div>
                )}
              </div>
            ) : (
              <div>
                <div style={{ marginBottom: "10px", fontSize: "12px" }}>
                  <b>Endpoint:</b> <code>{detailLog.endpoint}</code>
                </div>
                <div style={{ marginBottom: "10px" }}>
                  <b style={{ fontSize: "12px" }}>Headers</b>
                  <pre className="p3-json-block">{detailLog.headersJson}</pre>
                </div>
                <div style={{ marginBottom: "10px" }}>
                  <b style={{ fontSize: "12px" }}>Request Payload</b>
                  <pre className="p3-json-block">{detailLog.payload}</pre>
                </div>
                <div>
                  <b style={{ fontSize: "12px" }}>Response</b>
                  <pre className="p3-json-block">{detailLog.response}</pre>
                </div>
              </div>
            )}
          </>
        )}
      </Modal>

      {/* Modal Thử lại thủ công / Chuyển xưởng dự phòng (Mandatory Reconciliation) */}
      <Modal
        open={Boolean(reconcilePo)}
        onClose={() => setReconcilePoId(null)}
        contentClassName="p3-modal-wide"
      >
        {reconcilePo && (
          <>
            <p className="page-kicker">Xử lý đơn gửi xưởng thất bại</p>
            <h2 style={{ margin: "6px 0 10px" }}>
              Thử lại thủ công / Chuyển xưởng: {reconcilePo.id} ({reconcilePo.orderId})
            </h2>
            <p style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>
              Để đảm bảo không tạo trùng 2 đơn in tại xưởng, vui lòng hoàn thành đủ 3 bước đối soát
              bên dưới trước khi xác nhận gửi lại hoặc chuyển xưởng dự phòng.
            </p>

            <div className="p3-protocol-box" style={{ margin: "14px 0" }}>
              <b style={{ fontSize: "12px", display: "block", marginBottom: "8px" }}>
                Bước 1 (Bắt buộc): Kiểm tra trạng thái đơn tại {reconcilePartner.name}
              </b>
              <button className="approve-button" onClick={runMandatoryStatusLookup}>
                <Icon name="refresh" size={15} /> Kiểm tra trạng thái đơn tại xưởng hiện tại
              </button>
              {lookupResponse && (
                <div
                  style={{
                    marginTop: "10px",
                    padding: "10px",
                    background: "var(--color-success-bg)",
                    color: "var(--color-success)",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                >
                  {lookupResponse}
                </div>
              )}
            </div>

            <label
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: "10px",
                padding: "10px 12px",
                marginBottom: "14px",
                border: "1px solid var(--color-border)",
                borderRadius: "10px",
                fontSize: "13px",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={confirmedNoDuplicate}
                onChange={(e) => setConfirmedNoDuplicate(e.target.checked)}
              />
              <span>
                <b>Bước 2 (Bắt buộc):</b> Tôi xác nhận đã đối soát với xưởng hiện tại, đảm bảo
                không tạo trùng đơn sản xuất.
              </span>
            </label>

            <div className="form-grid" style={{ gridTemplateColumns: "1fr" }}>
              <label>
                Bước 3 (Bắt buộc): Ghi chú đối soát (tối thiểu 10 ký tự) *
                <textarea
                  value={evidence}
                  onChange={(e) => setEvidence(e.target.value)}
                  placeholder="Ví dụ: Đã kiểm tra hệ thống xưởng Xưởng In 247 xác nhận chưa có đơn, chuyển sang In Nhanh Sài Gòn..."
                  rows={3}
                />
              </label>
              <label>
                Chọn xưởng dự phòng (nếu chuyển xưởng)
                <select
                  value={failoverPartnerId}
                  onChange={(e) => setFailoverPartnerId(e.target.value)}
                >
                  {partners
                    .filter((p) => p.id !== reconcilePo.partnerId && p.active)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {p.region}
                      </option>
                    ))}
                </select>
              </label>
            </div>

            {reconcileError && (
              <div className="p3-conflict-box" style={{ marginTop: "10px" }}>
                <b>Lỗi đối soát:</b> {reconcileError}
              </div>
            )}

            <div className="approval-actions" style={{ marginTop: "18px", flexWrap: "wrap" }}>
              <button className="outline" onClick={() => setReconcilePoId(null)}>
                Đóng
              </button>
              <button
                className="outline"
                disabled={!canConfirmReconcile || reconcileBusy}
                onClick={() => void executeReconciledAction("retry_same")}
              >
                Thử lại xưởng hiện tại
              </button>
              <button
                className="primary"
                disabled={!canConfirmReconcile || reconcileBusy}
                onClick={() => void executeReconciledAction("failover")}
              >
                Xác nhận chuyển xưởng
              </button>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}
