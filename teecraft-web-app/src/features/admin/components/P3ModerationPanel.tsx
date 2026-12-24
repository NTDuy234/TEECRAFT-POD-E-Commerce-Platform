import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { ApprovalReasonCode, DesignItem } from "../../../domain/design";
import type {
  ApprovalLog,
  PartnerConfig,
  ProductionOrder,
  WebhookLog,
} from "../../../domain/fulfillment";
import type { StoreOrder } from "../../../domain/order";
import { Icon } from "../../../components/ui/Icon";
import { Modal } from "../../../components/ui/Modal";
import { PaginationBar } from "../../../components/ui/PaginationBar";
import {
  approveReviewDesignApi,
  fetchReviewSignedUrlApi,
  rejectReviewDesignApi,
  takedownReviewDesignApi,
} from "../../../services/api.client";
import { buildOutboundLog, formatNowTimestamp } from "../../fulfillment";

const AUTO_TECH_CHECKS = [
  "Độ phân giải chuẩn in (≥ 300 DPI, nền trong suốt)",
  "Nằm gọn vùng in an toàn 35 × 45 cm",
] as const;

const MANUAL_IP_CHECKS: Array<{
  label: string;
  reasonCode: ApprovalReasonCode;
  rejectTemplate: string;
}> = [
  {
    label: "Không vi phạm bản quyền / nhãn hiệu",
    reasonCode: "IP_VIOLATION",
    rejectTemplate: "Mẫu thiết kế chứa logo/nhân vật có dấu hiệu vi phạm bản quyền hoặc nhãn hiệu được bảo hộ.",
  },
  {
    label: "Nội dung phù hợp tiêu chuẩn cộng đồng",
    reasonCode: "PROHIBITED_CONTENT",
    rejectTemplate: "Nội dung hoặc câu chữ trên thiết kế chưa phù hợp tiêu chuẩn cộng đồng của TeeCraft.",
  },
  {
    label: "Hồ sơ khai báo bản quyền hợp lệ",
    reasonCode: "LICENSE_MISSING",
    rejectTemplate: "Thiếu hồ sơ hoặc giấy phép chứng minh quyền sử dụng thương mại hợp lệ.",
  },
];

const REASON_LABELS: Record<ApprovalReasonCode, string> = {
  IP_VIOLATION: "Nghi ngờ vi phạm bản quyền / nhãn hiệu",
  TRADEMARK_VIOLATION: "Vi phạm nhãn hiệu thương mại được bảo hộ",
  LOW_RESOLUTION: "Độ phân giải thấp hoặc nét mảnh dễ mất chi tiết khi in",
  PROHIBITED_CONTENT: "Nội dung không phù hợp chính sách cộng đồng",
  LICENSE_MISSING: "Thiếu tài liệu chứng minh quyền sử dụng thương mại",
};

const BG_PREVIEW_OPTIONS = [
  { name: "Trắng sáng", color: "#f8fafc" },
  { name: "Xám nhạt", color: "#e2e8f0" },
  { name: "Xanh Navy", color: "#1f2a44" },
  { name: "Than chì", color: "#334155" },
];

export function P3ModerationPanel({
  items,
  setItems,
  approvalLogs,
  setApprovalLogs,
  productionOrders,
  setProductionOrders,
  partners,
  setWebhookLogs,
  setOrders,
  demoMode,
  setDemoMode: _setDemoMode,
  backendOnline = false,
  onRefreshReview,
}: {
  items: DesignItem[];
  setItems: Dispatch<SetStateAction<DesignItem[]>>;
  approvalLogs: ApprovalLog[];
  setApprovalLogs: Dispatch<SetStateAction<ApprovalLog[]>>;
  productionOrders: ProductionOrder[];
  setProductionOrders: Dispatch<SetStateAction<ProductionOrder[]>>;
  partners: PartnerConfig[];
  setWebhookLogs: Dispatch<SetStateAction<WebhookLog[]>>;
  setOrders: Dispatch<SetStateAction<StoreOrder[]>>;
  demoMode: boolean;
  setDemoMode: Dispatch<SetStateAction<boolean>>;
  backendOnline?: boolean;
  onRefreshReview?: () => Promise<void>;
}) {
  const [subTab, setSubTab] = useState<"Pending" | "Approved" | "Rejected" | "Logs" | "Phase2">(
    "Pending",
  );
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number>(2);
  const [checks, setChecks] = useState<boolean[]>(MANUAL_IP_CHECKS.map(() => false));
  const [signedUrlSec, setSignedUrlSec] = useState(868);
  const [signedUrlMap, setSignedUrlMap] = useState<Record<string, string>>({});
  const [zoomed, setZoomed] = useState(false);
  const [previewBg, setPreviewBg] = useState("#1f2a44");
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [reasonCode, setReasonCode] = useState<ApprovalReasonCode>("IP_VIOLATION");
  const [rejectNote, setRejectNote] = useState("");
  const [takedownTarget, setTakedownTarget] = useState<DesignItem | null>(null);
  const [takedownNote, setTakedownNote] = useState("");
  const [takedownEvidenceUrl, setTakedownEvidenceUrl] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState("");
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSignedUrlSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const pendingList = items.filter((d) => d.status === "Chờ duyệt" || d.status === "Đang kiểm duyệt");
  const approvedList = items.filter((d) => d.status === "Đang bán");
  const rejectedList = items.filter((d) => d.status === "Từ chối" || d.status === "Đã gỡ (SHTT)");

  const activeList =
    subTab === "Pending" ? pendingList : subTab === "Approved" ? approvedList : rejectedList;
  const current = activeList.find((d) => d.id === selectedId) || activeList[0];

  const loadSignedUrlForDesign = async (design: DesignItem) => {
    setActionError("");
    if (!backendOnline || !design.apiApprovalId) {
      setSignedUrlSec(900);
      return;
    }
    try {
      const res = await fetchReviewSignedUrlApi(design.apiApprovalId);
      setSignedUrlMap((prev) => ({ ...prev, [design.apiApprovalId!]: res.url }));
      setSignedUrlSec(res.expiresInSeconds || 900);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Không thể cấp liên kết ảnh gốc từ kho lưu trữ bảo mật.");
    }
  };

  useEffect(() => {
    if (backendOnline && current?.apiApprovalId) {
      void loadSignedUrlForDesign(current);
    }
  }, [current?.apiApprovalId, backendOnline]);

  const checkedCount = checks.filter(Boolean).length;
  const allChecked = checkedCount === MANUAL_IP_CHECKS.length;

  const formatCountdown = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const resetChecklistAndRefreshUrl = (id: number) => {
    setSelectedId(id);
    setChecks(MANUAL_IP_CHECKS.map(() => false));
    setSignedUrlSec(900);
    setZoomed(false);
    setActionError("");
    setActionNotice("");
  };

  const handleApprove = async (design: DesignItem) => {
    if (!allChecked || signedUrlSec === 0 || actionBusy) return;
    setActionError("");
    setActionNotice("");

    if (backendOnline && design.apiApprovalId) {
      setActionBusy(true);
      try {
        await approveReviewDesignApi(design.apiApprovalId, {
          checklist: {
            resolution300Dpi: true,
            safeZoneFit: true,
            noIpViolation: checks[0],
            communityStandard: checks[1],
            validLicenseDoc: checks[2],
          },
          note: "Đạt 5/5 tiêu chí sở hữu trí tuệ & kỹ thuật in.",
        });
        setChecks(MANUAL_IP_CHECKS.map(() => false));
        setItems((prev) =>
          prev.map((d) =>
            d.id === design.id
              ? { ...d, status: "Đang bán", visible: true, reason: undefined, reasonCode: undefined }
              : d,
          ),
        );
        setActionNotice(`Đã phê duyệt và xuất bản "${design.name}" lên cửa hàng.`);
        await onRefreshReview?.();
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "Không thể phê duyệt thiết kế.");
      } finally {
        setActionBusy(false);
      }
      return;
    }

    const ts = formatNowTimestamp();
    setItems((prev) =>
      prev.map((d) =>
        d.id === design.id
          ? { ...d, status: "Đang bán", visible: true, reason: undefined, reasonCode: undefined }
          : d,
      ),
    );
    setApprovalLogs((prev) => [
      {
        id: `AL-${Date.now().toString().slice(-4)}`,
        designId: design.id,
        designCode: `TC-DES-${String(design.id).padStart(4, "0")}`,
        designName: design.name,
        action: "APPROVED",
        reviewer: "Chuyên viên thẩm định TeeCraft",
        note: "Đạt 5/5 tiêu chí sở hữu trí tuệ & kỹ thuật in. Sẵn sàng để Designer xuất bản.",
        timestamp: ts,
      },
      ...prev,
    ]);
    setChecks(MANUAL_IP_CHECKS.map(() => false));
  };

  const handleConfirmReject = async (design: DesignItem) => {
    if (rejectNote.trim().length < 10 || actionBusy) return;
    setActionError("");
    setActionNotice("");

    if (backendOnline && design.apiApprovalId) {
      setActionBusy(true);
      try {
        await rejectReviewDesignApi(design.apiApprovalId, {
          reasonCode,
          reasonDetail: rejectNote.trim(),
          checklist: {
            resolution300Dpi: true,
            safeZoneFit: true,
            noIpViolation: checks[0],
            communityStandard: checks[1],
            validLicenseDoc: checks[2],
          },
        });
        setRejectNote("");
        setRejectModalOpen(false);
        setChecks(MANUAL_IP_CHECKS.map(() => false));
        setActionNotice(`Đã từ chối thiết kế "${design.name}" (${reasonCode}).`);
        await onRefreshReview?.();
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "Không thể từ chối thiết kế.");
      } finally {
        setActionBusy(false);
      }
      return;
    }

    const ts = formatNowTimestamp();
    setItems((prev) =>
      prev.map((d) =>
        d.id === design.id
          ? { ...d, status: "Từ chối", reasonCode, reason: rejectNote.trim() }
          : d,
      ),
    );
    setApprovalLogs((prev) => [
      {
        id: `AL-${Date.now().toString().slice(-4)}`,
        designId: design.id,
        designCode: `TC-DES-${String(design.id).padStart(4, "0")}`,
        designName: design.name,
        action: "REJECTED",
        reviewer: "Chuyên viên thẩm định TeeCraft",
        reasonCode,
        note: rejectNote.trim(),
        timestamp: ts,
      },
      ...prev,
    ]);
    setRejectNote("");
    setRejectModalOpen(false);
    setChecks(MANUAL_IP_CHECKS.map(() => false));
  };

  const affectedOrdersForDesign = (designId: number) =>
    productionOrders.filter(
      (po) => po.status !== "Revoked" && po.items.some((it) => it.designId === designId),
    );

  const isTakedownValid =
    takedownNote.trim().length >= 10 && /^https?:\/\/\S+$/i.test(takedownEvidenceUrl.trim());

  const handleConfirmTakedown = async () => {
    if (!takedownTarget || !isTakedownValid || actionBusy) return;
    setActionError("");
    setActionNotice("");

    if (backendOnline && takedownTarget.apiDesignId) {
      setActionBusy(true);
      try {
        const res = await takedownReviewDesignApi(takedownTarget.apiDesignId, {
          reasonCode: "IP_VIOLATION",
          reasonDetail: takedownNote.trim(),
          evidenceUrl: takedownEvidenceUrl.trim(),
        });
        const affected = res.affectedOrders || [];
        const autoRevoked = affected.filter((a) => a.action === "REVOKED_AND_REFUNDED").length;
        const manualFlagged = affected.length - autoRevoked;
        setActionNotice(
          `Đã gỡ khẩn cấp "${takedownTarget.name}" (tác động ${affected.length} đơn: thu hồi ${autoRevoked}, chuyển hậu mãi ${manualFlagged}).`,
        );
        setTakedownNote("");
        setTakedownEvidenceUrl("");
        setTakedownTarget(null);
        await onRefreshReview?.();
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "Không thể gỡ mẫu thiết kế.");
      } finally {
        setActionBusy(false);
      }
      return;
    }

    const ts = formatNowTimestamp();
    const impacted = affectedOrdersForDesign(takedownTarget.id);

    setItems((prev) =>
      prev.map((d) =>
        d.id === takedownTarget.id
          ? {
              ...d,
              status: "Đã gỡ (SHTT)",
              visible: false,
              reasonCode: "IP_VIOLATION",
              takedownEvidenceUrl: takedownEvidenceUrl.trim(),
              reason: `[Gỡ mẫu khẩn cấp] ${takedownNote.trim()}`,
            }
          : d,
      ),
    );

    setApprovalLogs((prev) => [
      {
        id: `AL-${Date.now().toString().slice(-4)}`,
        designId: takedownTarget.id,
        designCode: `TC-DES-${String(takedownTarget.id).padStart(4, "0")}`,
        designName: takedownTarget.name,
        action: "TAKEDOWN",
        reviewer: "Chuyên viên thẩm định TeeCraft",
        reasonCode: "IP_VIOLATION",
        evidenceUrl: takedownEvidenceUrl.trim(),
        note: `${takedownNote.trim()} - Bằng chứng: ${takedownEvidenceUrl.trim()} - Tác động ${impacted.length} đơn sản xuất.`,
        timestamp: ts,
      },
      ...prev,
    ]);

    if (impacted.length > 0) {
      const revokedOrderIds: string[] = [];
      setProductionOrders((prev) =>
        prev.map((po) => {
          if (!impacted.some((imp) => imp.id === po.id)) return po;
          const partner = partners.find((p) => p.id === po.partnerId) || partners[0];
          const canRevokeCleanly = po.status === "Pending" || po.status === "Acknowledged";

          if (canRevokeCleanly) {
            revokedOrderIds.push(po.orderId);
            setWebhookLogs((logs) => [
              buildOutboundLog({
                logs,
                po,
                partner,
                event: "REVOKE_ORDER",
                kind: "revoke",
                httpStatus: "200 OK",
                status: "Success",
                latencyMs: 185,
                responseObj: { revoked: true, reason: "IP_TAKEDOWN" },
              }),
              ...logs,
            ]);
            return {
              ...po,
              status: "Revoked",
              takenDownImpact: true,
              updatedAt: ts,
              history: [
                ...po.history,
                {
                  id: `PSH-TD-${Date.now()}`,
                  fromStatus: po.status,
                  toStatus: "Revoked",
                  actor: "Hệ thống thu hồi đơn sản xuất",
                  source: "Admin Takedown",
                  note: "Xưởng chấp nhận thu hồi (200 OK). Đã chuyển trạng thái Revoked và báo hủy sang Đơn hàng.",
                  timestamp: ts,
                },
              ],
            };
          }

          setWebhookLogs((logs) => [
            buildOutboundLog({
              logs,
              po,
              partner,
              event: "REVOKE_ORDER",
              kind: "revoke",
              httpStatus: "409 Conflict",
              status: "Failed",
              latencyMs: 210,
              responseObj: { error: "ALREADY_PRINTING", retryable: false },
            }),
            ...logs,
          ]);
          return {
            ...po,
            revokeConflict409: true,
            takenDownImpact: true,
            lastError:
              "Xưởng báo đang in/đã đóng gói (409) khi gỡ mẫu — đã tạo hồ sơ chuyển bộ phận Đơn hàng & Hậu mãi xử lý.",
            updatedAt: ts,
            history: [
              ...po.history,
              {
                id: `PSH-TD409-${Date.now()}`,
                fromStatus: po.status,
                toStatus: po.status,
                actor: "Hệ thống thu hồi đơn sản xuất",
                source: "Admin Takedown",
                note: "Xưởng báo đang in/đóng gói (409) -> giữ nguyên trạng thái sản xuất, không thử lại & chuyển Đơn hàng/Hậu mãi.",
                timestamp: ts,
              },
            ],
          };
        }),
      );

      if (revokedOrderIds.length > 0) {
        setOrders((prev) =>
          prev.map((ord) =>
            revokedOrderIds.includes(ord.id) ? { ...ord, status: "Đã hủy" } : ord,
          ),
        );
      }
    }

    setTakedownNote("");
    setTakedownEvidenceUrl("");
    setTakedownTarget(null);
  };

  return (
    <>
      <div className="dash-head admin-page-head">
        <div>
          <p>Kiểm duyệt thiết kế</p>
          <h1>Xét duyệt thiết kế & Bản quyền</h1>
          <span>
            Thẩm định nội dung, quyền sở hữu trí tuệ và chất lượng hình in trước khi Designer xuất
            bản ra cửa hàng.
          </span>
        </div>
        <div className="p3-header-controls">
          <button className="outline" onClick={() => setSubTab("Logs")}>
            <Icon name="lock" size={16} /> Lịch sử thẩm định ({approvalLogs.length})
          </button>
        </div>
      </div>

      <div className="p3-subtabs">
        <button
          className={subTab === "Pending" ? "active" : ""}
          onClick={() => setSubTab("Pending")}
        >
          Chờ duyệt <span className="p3-count-pill">{pendingList.length}</span>
        </button>
        <button
          className={subTab === "Approved" ? "active" : ""}
          onClick={() => setSubTab("Approved")}
        >
          Đã duyệt <span className="p3-count-pill">{approvedList.length}</span>
        </button>
        <button
          className={subTab === "Rejected" ? "active" : ""}
          onClick={() => setSubTab("Rejected")}
        >
          Đã từ chối <span className="p3-count-pill">{rejectedList.length}</span>
        </button>
        <button className={subTab === "Logs" ? "active" : ""} onClick={() => setSubTab("Logs")}>
          Lịch sử thẩm định <span className="p3-count-pill">{approvalLogs.length}</span>
        </button>
      </div>

      {actionError && (
        <div
          className="p3-conflict-box"
          style={{ marginBottom: "14px", borderColor: "var(--color-danger)" }}
        >
          <b>Lỗi kiểm duyệt:</b> {actionError}
        </div>
      )}
      {actionNotice && (
        <div
          className="p3-preflight-card"
          style={{ marginBottom: "14px", background: "var(--color-success-bg)", color: "var(--color-success)" }}
        >
          <b>{actionNotice}</b>
        </div>
      )}

      {subTab === "Logs" ? (
        <section className="admin-surface admin-data-section">
          <div className="admin-section-head">
            <div>
              <p>Nhật ký kiểm duyệt</p>
              <h2>Lịch sử thẩm định bản quyền</h2>
            </div>
            <span className="p3-lock-pill">
              <Icon name="lock" size={13} /> Chỉ đọc - Không cho phép sửa hoặc xóa
            </span>
          </div>
          <div className="admin-table-wrap">
            <div
              className="admin-order-row admin-table-head"
              style={{ gridTemplateColumns: "110px 1.1fr 125px 1.1fr 1.9fr 140px" }}
            >
              <span>Mã hồ sơ</span>
              <span>Thiết kế</span>
              <span>Mốc xử lý</span>
              <span>Người thực hiện</span>
              <span>Ghi chú & Bằng chứng</span>
              <span>Thời gian</span>
            </div>
            {approvalLogs.map((log) => {
              const actionMap: Record<string, string> = {
                SUBMITTED: "Đã gửi duyệt",
                APPROVED: "Đã duyệt",
                REJECTED: "Từ chối",
                TAKEDOWN: "Gỡ bản quyền",
              };
              const cleanReviewer = log.reviewer
                .replace(/\(DESIGNER\)/g, "(Nhà thiết kế)")
                .replace(/\(REVIEWER\)/g, "(Kiểm duyệt viên)")
                .replace(/\(ADMIN\)/g, "(Quản trị viên)");
              const cleanNote = log.note.replace(/\bSHTT\b/g, "bản quyền");
              return (
                <div
                  key={log.id}
                  className="admin-order-row"
                  style={{ gridTemplateColumns: "110px 1.1fr 125px 1.1fr 1.9fr 140px" }}
                >
                  <span>{log.designCode}</span>
                  <b>{log.designName}</b>
                  <i className={`p3-badge ${log.action.toLowerCase()}`}>
                    {actionMap[log.action] || log.action}
                  </i>
                  <span>{cleanReviewer}</span>
                  <span>
                    {cleanNote}
                    {log.evidenceUrl && (
                      <small style={{ display: "block", color: "var(--brand-primary-ink)" }}>
                        Bằng chứng: {log.evidenceUrl}
                      </small>
                    )}
                  </span>
                  <span>{log.timestamp}</span>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <div className="approval-layout">
          <section className="admin-surface approval-queue">
            <div className="admin-section-head">
              <div>
                <p>Hàng đợi thẩm định</p>
                <h2>{String(activeList.length).padStart(2, "0")} hồ sơ</h2>
              </div>
              <span>Mới nhất trước</span>
            </div>
            {activeList.slice((page - 1) * 8, page * 8).map((design) => (
              <button
                className={current?.id === design.id ? "active" : ""}
                onClick={() => resetChecklistAndRefreshUrl(design.id)}
                key={design.id}
              >
                <img src={design.image} alt={design.name} />
                <span>
                  <b>{design.name}</b>
                  <small>
                    {design.designer || "DrMonekers"} - {design.submitted || design.date}
                  </small>
                </span>
                <i
                  className={`p3-badge ${
                    design.status === "Chờ duyệt" || design.status === "Đang kiểm duyệt"
                      ? "warning"
                      : design.status === "Từ chối" || design.status === "Đã gỡ (SHTT)"
                        ? "danger"
                        : "success"
                  }`}
                >
                  {design.status === "Chờ duyệt" || design.status === "Đang kiểm duyệt"
                    ? "Chờ duyệt"
                    : design.status === "Từ chối"
                      ? "Từ chối"
                      : design.status === "Đã gỡ (SHTT)"
                        ? "Đã gỡ"
                        : "Đang bán"}
                </i>
              </button>
            ))}
            {!activeList.length && (
              <div className="empty-state">Không có thiết kế nào trong danh mục này.</div>
            )}
            <PaginationBar
              page={page}
              totalItems={activeList.length}
              pageSize={8}
              onPageChange={setPage}
              itemLabel="hồ sơ"
            />
          </section>

          {current ? (
            <section className="admin-surface approval-detail">
              <div className={`p3-signed-bar ${signedUrlSec === 0 ? "expired" : ""}`}>
                <div>
                  <Icon name={signedUrlSec === 0 ? "alert" : "lock"} size={15} />{" "}
                  <b>
                    {signedUrlSec === 0
                      ? "Liên kết xem ảnh gốc đã hết hạn (15 phút)"
                      : `Liên kết bảo mật - còn ${formatCountdown(signedUrlSec)}`}
                  </b>
                </div>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <button
                    className="outline"
                    onClick={() =>
                      backendOnline && current ? void loadSignedUrlForDesign(current) : setSignedUrlSec(900)
                    }
                  >
                    <Icon name="refresh" size={14} /> Làm mới link
                  </button>
                </div>
              </div>

              <div className="p3-viewer-toolbar">
                <div className="p3-bg-dots">
                  <span style={{ color: "var(--color-text-secondary)", marginRight: "4px" }}>
                    Đổi nền phôi áo:
                  </span>
                  {BG_PREVIEW_OPTIONS.map((bg) => (
                    <button
                      key={bg.name}
                      title={bg.name}
                      aria-label={`Đổi nền ${bg.name}`}
                      className={previewBg === bg.color ? "active" : ""}
                      style={{ backgroundColor: bg.color }}
                      onClick={() => setPreviewBg(bg.color)}
                    />
                  ))}
                </div>
                <button className="outline" onClick={() => setZoomed((z) => !z)}>
                  <Icon name="eye" size={14} /> {zoomed ? "Thu gọn 100%" : "Phóng to 150%"}
                </button>
              </div>

              <div className="approval-visuals">
                {signedUrlSec === 0 ? (
                  <div className="p3-expired-stage">
                    <Icon name="lock" size={32} />
                    <b>Liên kết xem ảnh gốc đã hết hạn</b>
                    <small>
                      Bấm nút "Làm mới link" để cấp lại đường dẫn bảo mật có hiệu lực trong 15 phút.
                    </small>
                  </div>
                ) : (
                  <>
                    <div style={{ background: "var(--color-bg-muted)" }}>
                      <span>Ảnh thiết kế gốc</span>
                      <img
                        src={(current.apiApprovalId && signedUrlMap[current.apiApprovalId]) || current.image}
                        alt={`Ảnh gốc ${current.name}`}
                        onError={(e) => {
                          if (e.currentTarget.src !== current.image) {
                            e.currentTarget.src = current.image;
                          }
                        }}
                        style={{
                          transform: zoomed ? "scale(1.45)" : "scale(1)",
                          transition: "transform 220ms ease",
                        }}
                      />
                    </div>
                    <div
                      className="approval-mockup"
                      style={{ backgroundColor: previewBg, transition: "background-color 200ms" }}
                    >
                      <span>Xem trước trên nền áo</span>
                      <img
                        src={(current.apiApprovalId && signedUrlMap[current.apiApprovalId]) || current.image}
                        alt={`Mockup ${current.name}`}
                        onError={(e) => {
                          if (e.currentTarget.src !== current.image) {
                            e.currentTarget.src = current.image;
                          }
                        }}
                        style={{
                          transform: zoomed ? "scale(1.3)" : "scale(1)",
                          transition: "transform 220ms ease",
                        }}
                      />
                      <b>MẶT TRƯỚC</b>
                    </div>
                  </>
                )}
              </div>

              <div className="approval-info">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: "12px",
                    flexWrap: "wrap",
                  }}
                >
                  <div>
                    <p>Hồ sơ TC-DES-{String(current.id).padStart(4, "0")}</p>
                    <h2>{current.name}</h2>
                    <span>{current.category}</span>
                  </div>
                  {current.status === "Đang bán" && (
                    <button className="reject-button" onClick={() => setTakedownTarget(current)}>
                      <Icon name="ban" size={15} /> Gỡ mẫu khẩn cấp
                    </button>
                  )}
                </div>

                <dl>
                  <div>
                    <dt>Nhà thiết kế</dt>
                    <dd>
                      <b>{current.designer || "DrMonekers"}</b>
                      <small>
                        {current.designerEmail || "linh.nguyen@studio.vn"} - 
                        {current.tier || "Designer cấp Bạc"}
                      </small>
                    </dd>
                  </div>
                  <div>
                    <dt>Giấy phép & Tệp</dt>
                    <dd>
                      <b>{current.license || "Tác giả sở hữu toàn bộ bản quyền"}</b>
                      <small>{current.proof || "ban-quyen-artwork.pdf - 1,8 MB"}</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Thông số tệp in</dt>
                    <dd>
                      <b>{current.resolution || "4800 × 5600 px"} - PNG nền trong suốt</b>
                      <small>Đã kiểm tra tính toàn vẹn tệp tải lên</small>
                    </dd>
                  </div>
                </dl>

                {(current.status === "Chờ duyệt" || current.status === "Đang kiểm duyệt") && (
                  <>
                    <div className="p3-checklist">
                      <div className="tc-auto-checks">
                        {AUTO_TECH_CHECKS.map((item) => (
                          <span className="tc-auto-check-pill" key={item}>
                            <Icon name="check" size={13} /> {item}
                          </span>
                        ))}
                      </div>

                      <div className="p3-checklist-head">
                        <span>Thẩm định bản quyền & nội dung ({checkedCount}/3)</span>
                        <button
                          type="button"
                          className="tc-checklist-quick-btn"
                          onClick={() =>
                            setChecks(MANUAL_IP_CHECKS.map(() => !allChecked))
                          }
                        >
                          {allChecked ? "Bỏ chọn" : "Đạt cả 3"}
                        </button>
                      </div>

                      {MANUAL_IP_CHECKS.map((item, idx) => (
                        <div className="tc-check-row" key={item.reasonCode}>
                          <label>
                            <input
                              type="checkbox"
                              checked={checks[idx]}
                              onChange={() =>
                                setChecks((prev) => prev.map((v, i) => (i === idx ? !v : v)))
                              }
                            />
                            <span>{item.label}</span>
                          </label>
                          <button
                            type="button"
                            className="tc-check-row-action"
                            onClick={() => {
                              setReasonCode(item.reasonCode);
                              setRejectNote(item.rejectTemplate);
                              setRejectModalOpen(true);
                            }}
                          >
                            Báo vi phạm
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="approval-actions">
                      <button
                        className="reject-button"
                        onClick={() => {
                          setRejectNote("");
                          setRejectModalOpen(true);
                        }}
                      >
                        Từ chối thiết kế
                      </button>
                      <button
                        className="approve-button"
                        disabled={!allChecked || signedUrlSec === 0 || actionBusy}
                        onClick={() => void handleApprove(current)}
                      >
                        <Icon name="check" size={17} />{" "}
                        {allChecked
                          ? "Duyệt thiết kế"
                          : `Duyệt thiết kế (chờ xác nhận ${checkedCount}/3)`}
                      </button>
                    </div>
                  </>
                )}

                {current.reason && (
                  <div className="p3-conflict-box" style={{ marginTop: "14px" }}>
                    <b>Lý do từ chối / gỡ mẫu: </b>
                    {current.reason}
                  </div>
                )}
              </div>
            </section>
          ) : (
            <section className="admin-surface approval-detail approval-empty">
              <span className="success-icon">
                <Icon name="check" size={26} />
              </span>
              <h2>Không còn hồ sơ trong danh mục này</h2>
              <p>Thiết kế mới do Designer gửi sẽ xuất hiện tại đây.</p>
            </section>
          )}
        </div>
      )}

      {/* Modal Từ chối */}
      <Modal
        open={rejectModalOpen}
        onClose={() => setRejectModalOpen(false)}
        contentClassName="p3-modal-wide"
      >
        <p className="page-kicker">Từ chối hồ sơ thiết kế</p>
        <h2 style={{ margin: "6px 0 14px" }}>Từ chối mẫu: {current?.name}</h2>
        <div className="form-grid" style={{ gridTemplateColumns: "1fr" }}>
          <label>
            Nhóm lý do từ chối *
            <select
              value={reasonCode}
              onChange={(e) => setReasonCode(e.target.value as ApprovalReasonCode)}
            >
              {(Object.keys(REASON_LABELS) as ApprovalReasonCode[]).map((code) => (
                <option key={code} value={code}>
                  {REASON_LABELS[code]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Phản hồi chi tiết cho Nhà thiết kế (tối thiểu 10 ký tự) *
            <textarea
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="Mô tả rõ điểm cần chỉnh sửa hoặc vấn đề bản quyền..."
              rows={4}
            />
          </label>
        </div>
        <div className="approval-actions" style={{ marginTop: "18px" }}>
          <button className="outline" onClick={() => setRejectModalOpen(false)}>
            Hủy
          </button>
          <button
            className="reject-button"
            disabled={rejectNote.trim().length < 10}
            onClick={() => current && handleConfirmReject(current)}
          >
            Xác nhận từ chối
          </button>
        </div>
      </Modal>

      {/* Modal Gỡ mẫu khẩn cấp (Takedown) */}
      <Modal
        open={Boolean(takedownTarget)}
        onClose={() => setTakedownTarget(null)}
        contentClassName="p3-modal-wide"
      >
        {takedownTarget && (
          <>
            <p className="page-kicker">Gỡ mẫu khẩn cấp vì vi phạm bản quyền</p>
            <h2 style={{ margin: "6px 0 10px" }}>Gỡ mẫu thiết kế: {takedownTarget.name}</h2>
            <p style={{ fontSize: "13px", color: "var(--color-text-secondary)" }}>
              Mẫu áo sẽ bị ẩn khỏi cửa hàng ngay lập tức. Với các đơn sản xuất đang mở bên dưới, hệ
              thống thu hồi đơn chưa in hoặc chuyển bộ phận Đơn hàng & Hậu mãi nếu xưởng đã vào
              khâu in/đóng gói (bộ phận kiểm duyệt không thực hiện hoàn tiền trực tiếp tại đây).
            </p>

            <table className="p3-impact-table">
              <thead>
                <tr>
                  <th>Đơn sản xuất / Đơn hàng</th>
                  <th>Trạng thái</th>
                  <th>Hướng xử lý tự động</th>
                </tr>
              </thead>
              <tbody>
                {affectedOrdersForDesign(takedownTarget.id).length === 0 ? (
                  <tr>
                    <td colSpan={3}>Không có đơn sản xuất nào đang mở liên quan mẫu này.</td>
                  </tr>
                ) : (
                  affectedOrdersForDesign(takedownTarget.id).map((po) => {
                    const willRevoke = po.status === "Pending" || po.status === "Acknowledged";
                    return (
                      <tr key={po.id}>
                        <td>
                          <b>{po.id}</b> ({po.orderId})
                        </td>
                        <td>
                          <i className={`p3-badge ${po.status.toLowerCase()}`}>{po.status}</i>
                        </td>
                        <td>
                          {willRevoke ? (
                            <span style={{ color: "var(--color-success)", fontWeight: 600 }}>
                              Thu hồi đơn kịp thời &amp; báo hủy đơn hàng
                            </span>
                          ) : (
                            <span style={{ color: "var(--color-danger)", fontWeight: 600 }}>
                              Đang in / đóng gói → Chuyển Đơn hàng &amp; Hậu mãi
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>

            <div className="form-grid" style={{ gridTemplateColumns: "1fr" }}>
              <label>
                Lý do gỡ mẫu khẩn cấp (tối thiểu 10 ký tự) *
                <textarea
                  value={takedownNote}
                  onChange={(e) => setTakedownNote(e.target.value)}
                  placeholder="Ghi rõ nội dung yêu cầu gỡ bỏ từ chủ sở hữu bản quyền..."
                  rows={3}
                />
              </label>
              <label>
                Đường dẫn bằng chứng khiếu nại (https://...) *
                <input
                  value={takedownEvidenceUrl}
                  onChange={(e) => setTakedownEvidenceUrl(e.target.value)}
                  placeholder="https://drive.teecraft.vn/evidence/ban-quyen-case-102"
                />
              </label>
            </div>
            <div className="approval-actions" style={{ marginTop: "16px" }}>
              <button className="outline" onClick={() => setTakedownTarget(null)}>
                Đóng
              </button>
              <button
                className="reject-button"
                disabled={!isTakedownValid}
                onClick={handleConfirmTakedown}
              >
                <Icon name="ban" size={15} /> Xác nhận gỡ mẫu khẩn cấp
              </button>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}
