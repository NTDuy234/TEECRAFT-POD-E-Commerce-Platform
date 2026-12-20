import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { FaultParty } from "../../../domain/finance";
import { RETURN_STATUSES, type ReturnRequest, type ReturnStatus } from "../../../domain/return-request";
import { formatPrice } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { PaginationBar } from "../../../components/ui/PaginationBar";
import { humanizeStatusOrEnum, shortFileName, shortId } from "../../../utils/display";
import {
  ApiClientError,
  decideAdminReturnApi,
  fetchReturnEvidenceSignedUrlApi,
} from "../../../services/api.client";

const FAULT_LABELS: Record<FaultParty, string> = {
  FACTORY: "Lỗi Xưởng in (Cấn trừ công nợ xưởng)",
  CARRIER: "Lỗi Đơn vị vận chuyển (Yêu cầu bồi thường)",
  DESIGNER_TEECRAFT: "Vi phạm bản quyền / Thiết kế (Truy thu hoa hồng)",
  CUSTOMER: "Phía Khách hàng (Từ chối hoặc thu phí gửi lại)",
};

function returnBadgeClass(status: ReturnStatus) {
  if (status === "Từ chối") return "rejected";
  if (status === "Đã duyệt" || status === "Đã hoàn tiền" || status === "Đã đóng") return "packed";
  return "warning";
}

export function P4ReturnsPanel({
  returnRequests,
  setReturnRequests,
  onOrderRefunded,
  backendOnline = false,
  onRefreshAll,
}: {
  returnRequests: ReturnRequest[];
  setReturnRequests: Dispatch<SetStateAction<ReturnRequest[]>>;
  onOrderRefunded?: (orderId: string) => void;
  backendOnline?: boolean;
  onRefreshAll?: () => Promise<void>;
}) {
  const [statusFilter, setStatusFilter] = useState<"Tất cả" | ReturnStatus>("Tất cả");
  const [selectedId, setSelectedId] = useState<number>(returnRequests[0]?.id || 1);
  const [page, setPage] = useState(1);
  const [faultParty, setFaultParty] = useState<FaultParty>("FACTORY");
  const [note, setNote] = useState("");
  const [signedSec, setSignedSec] = useState(840);
  const [signedEvidenceUrl, setSignedEvidenceUrl] = useState<string | null>(null);
  const [evidenceError, setEvidenceError] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSignedSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const filtered =
    statusFilter === "Tất cả"
      ? returnRequests
      : returnRequests.filter((r) => r.status === statusFilter);
  const current = returnRequests.find((r) => r.id === selectedId) || filtered[0] || returnRequests[0];

  const loadSignedEvidence = async (req?: ReturnRequest) => {
    if (!backendOnline || !req?.apiEvidenceIds?.[0]) {
      setSignedEvidenceUrl(null);
      return;
    }
    try {
      const res = await fetchReturnEvidenceSignedUrlApi(req.apiEvidenceIds[0]);
      setSignedEvidenceUrl(res.url);
      setSignedSec(res.expiresInSeconds || 900);
      setEvidenceError("");
    } catch (err) {
      setSignedEvidenceUrl(null);
      setEvidenceError(
        err instanceof ApiClientError
          ? `Không tải được ảnh bằng chứng (${err.message}).`
          : "Không thể tải liên kết ảnh bằng chứng.",
      );
    }
  };

  useEffect(() => {
    loadSignedEvidence(current);
  }, [current?.apiReturnRequestId, backendOnline]);

  const selectRequest = (req: ReturnRequest) => {
    setSelectedId(req.id);
    setFaultParty(req.faultParty || "FACTORY");
    setNote(req.adminReason || "");
    setSignedSec(900);
    setActionMsg("");
    loadSignedEvidence(req);
  };

  const fmtTime = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;

  const handleReject = async () => {
    if (!current || !note.trim() || submitting) return;
    if (backendOnline && current.apiReturnRequestId) {
      setSubmitting(true);
      setActionMsg("");
      try {
        await decideAdminReturnApi(current.apiReturnRequestId, {
          decision: "REJECT",
          faultParty: "CUSTOMER",
          rejectReason: note.trim(),
        });
        await onRefreshAll?.();
        setActionMsg(`Đã từ chối hồ sơ ${current.code} trên hệ thống.`);
      } catch (err) {
        setActionMsg(err instanceof ApiClientError ? err.message : "Không thể từ chối hồ sơ.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setReturnRequests((prev) =>
      prev.map((r) =>
        r.id === current.id
          ? { ...r, status: "Từ chối", faultParty: "CUSTOMER", adminReason: note.trim() }
          : r,
      ),
    );
  };

  const handleApprove = async () => {
    if (!current || submitting) return;
    const isRefund = current.solution === "Hoàn tiền";
    if (backendOnline && current.apiReturnRequestId) {
      setSubmitting(true);
      setActionMsg("");
      try {
        await decideAdminReturnApi(current.apiReturnRequestId, {
          decision: "APPROVE",
          faultParty,
          resolutionType: isRefund ? "REFUND" : "REPRINT",
          refundType: "FULL",
          refundAmount: current.refundAmount,
        });
        await onRefreshAll?.();
        setActionMsg(
          isRefund
            ? `Đã phê duyệt hoàn tiền ${formatPrice(current.refundAmount || 0)} & cấn trừ sổ cái bên ${faultParty}.`
            : `Đã phê duyệt In lại (REPRINT) & đẩy xưởng sản xuất miễn phí.`,
        );
      } catch (err) {
        setActionMsg(err instanceof ApiClientError ? err.message : "Không thể phê duyệt hồ sơ.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setReturnRequests((prev) =>
      prev.map((r) =>
        r.id === current.id
          ? {
              ...r,
              faultParty,
              status: isRefund ? "Đang hoàn tiền" : "Đã duyệt",
              refundStatus: isRefund ? "Đang hoàn tiền" : r.refundStatus,
              idempotencyKey: r.idempotencyKey || `REF-${current.id}-${Date.now().toString().slice(-4)}`,
              adminReason:
                note.trim() ||
                `Đã duyệt ${current.solution.toLowerCase()} - Trách nhiệm: ${FAULT_LABELS[faultParty]}.`,
            }
          : r,
      ),
    );
  };

  const handleRetryVNPayRefund = () => {
    if (!current) return;
    setReturnRequests((prev) =>
      prev.map((r) =>
        r.id === current.id
          ? {
              ...r,
              status: "Đã hoàn tiền",
              refundStatus: "Hoàn tiền thành công",
              adminReason: `Đã hoàn tiền qua VNPay thành công (mã giao dịch ${r.idempotencyKey}) và ghi nhận đối soát công nợ.`,
            }
          : r,
      ),
    );
    onOrderRefunded?.(current.orderId);
  };

  const handleClose = () => {
    if (!current) return;
    setReturnRequests((prev) =>
      prev.map((r) =>
        r.id === current.id
          ? {
              ...r,
              status: current.solution === "Hoàn tiền" ? "Đã hoàn tiền" : "Đã đóng",
              refundStatus:
                current.solution === "Hoàn tiền" ? "Hoàn tiền thành công" : r.refundStatus,
            }
          : r,
      ),
    );
    if (current.solution === "Hoàn tiền") {
      onOrderRefunded?.(current.orderId);
    }
  };

  return (
    <div className="p3-panel">
      <div className="dash-head admin-page-head">
        <div>
          <p>Hậu mãi & Hoàn tiền</p>
          <h1>Kiểm duyệt Đổi trả & Hoàn tiền</h1>
          <span>
            Xác minh ảnh/video bằng chứng (liên kết bảo mật 15 phút), phân định 4 bên chịu lỗi và hoàn tiền an toàn qua cổng thanh toán.
          </span>
        </div>
      </div>

      {actionMsg && (
        <div
          className="p3-signed-bar"
          style={{ background: "var(--brand-primary-soft)", borderColor: "var(--brand-primary)", marginBottom: 12 }}
        >
          <span>
            <Icon name="check" size={14} /> {actionMsg}
          </span>
          <button className="outline" onClick={() => setActionMsg("")}>
            Đóng
          </button>
        </div>
      )}

      <div className="p3-subtabs">
        {(["Tất cả", ...RETURN_STATUSES] as const).map((st) => (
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
                ? returnRequests.length
                : returnRequests.filter((r) => r.status === st).length}
            </span>
          </button>
        ))}
      </div>

      <div className="return-admin-layout">
        <section className="admin-surface return-list">
          <div className="admin-section-head">
            <div>
              <p>Danh sách hồ sơ</p>
              <h2>{filtered.length} yêu cầu</h2>
            </div>
          </div>
          {filtered.slice((page - 1) * 10, page * 10).map((req) => (
            <article
              key={req.id}
              className={current?.id === req.id ? "active" : ""}
              onClick={() => selectRequest(req)}
            >
              <img src={req.image} alt={req.evidenceName} />
              <div>
                <span>
                  {shortId(req.code, 14)} | {req.date} {req.isDL07 ? "| Bản quyền" : ""}
                </span>
                <h3>{humanizeStatusOrEnum(req.reason)}</h3>
                <p>
                  {req.customer} | {shortId(req.orderId, 14)}
                </p>
              </div>
              <i className={`p3-badge ${returnBadgeClass(req.status)}`}>{req.status}</i>
            </article>
          ))}
          <PaginationBar
            page={page}
            totalItems={filtered.length}
            pageSize={10}
            onPageChange={setPage}
            itemLabel="yêu cầu"
          />
        </section>

        {current && (
          <section className="admin-surface return-review">
            <div className={`p3-signed-bar ${signedSec === 0 || evidenceError ? "expired" : ""}`}>
              <span>
                <Icon name="lock" size={14} />{" "}
                {evidenceError
                  ? evidenceError
                  : signedSec > 0
                    ? `Liên kết bảo mật xem bằng chứng còn hiệu lực: ${fmtTime(signedSec)}`
                    : "Liên kết xem ảnh bằng chứng đã hết hạn (15 phút)"}
              </span>
              <div style={{ display: "flex", gap: 6 }}>
                <button className="outline" onClick={() => (backendOnline ? loadSignedEvidence(current) : setSignedSec(900))}>
                  Làm mới liên kết
                </button>
              </div>
            </div>

            {signedSec === 0 ? (
              <div className="p3-expired-stage" style={{ marginBottom: 16 }}>
                <Icon name="lock" size={24} />
                <b>Liên kết xem bằng chứng (15 phút) đã hết hạn</b>
                <small>Hệ thống tự động khóa truy cập để bảo vệ hình ảnh riêng tư của khách hàng.</small>
                <button className="primary" style={{ margin: 0 }} onClick={() => (backendOnline ? loadSignedEvidence(current) : setSignedSec(900))}>
                  Cấp lại liên kết mới
                </button>
              </div>
            ) : (
              <div className="return-proof">
                <img src={signedEvidenceUrl || current.image} alt={current.evidenceName} />
                <span title={current.evidenceName}>{shortFileName(current.evidenceName, 26)}</span>
              </div>
            )}

            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
              {current.isDL07 && (
                <i className="p3-badge takedown">Vi phạm bản quyền sau in - Miễn hạn 7 ngày</i>
              )}
              <i className="p3-badge info">
                Hình thức hoàn: {current.refundType === "PARTIAL" ? "Một phần theo sản phẩm" : "Toàn bộ đơn hàng"}
              </i>
              {current.refundStatus && (
                <i
                  className={`p3-badge ${
                    current.refundStatus === "Hoàn tiền lỗi"
                      ? "failedfinal"
                      : current.refundStatus === "Hoàn tiền thành công"
                        ? "packed"
                        : "warning"
                  }`}
                >
                  {current.refundStatus}
                </i>
              )}
            </div>

            <h2 style={{ marginTop: 4 }}>{current.code} — {current.orderId}</h2>

            <dl>
              <div>
                <dt>Khách hàng</dt>
                <dd>
                  <b>{current.customer}</b>
                  <small>{current.phone}</small>
                </dd>
              </div>
              <div>
                <dt>Sản phẩm & Lý do</dt>
                <dd>
                  <b>{current.itemName || current.reason}</b>
                  <small>{current.detail}</small>
                </dd>
              </div>
              <div>
                <dt>Giá trị hoàn dự kiến</dt>
                <dd>
                  <b>{formatPrice(current.refundAmount || 280000)}</b>
                  <small>{current.refundMethod || current.solution}</small>
                </dd>
              </div>
            </dl>

            <div style={{ marginTop: 14, marginBottom: 14 }}>
              <b style={{ display: "block", fontSize: 13, marginBottom: 8 }}>
                Chọn bên chịu trách nhiệm (Tự động cấn trừ sổ cái đối soát)
              </b>
                {(() => {
                  const isClosedTicket = !["Mới gửi", "Đang xét duyệt"].includes(current.status);
                  return (
                    <>
                      <div className="tc-fault-grid">
                        {(
                          [
                            ["FACTORY", "Lỗi Xưởng in", "Hoàn khách - Trừ công nợ xưởng"],
                            ["CARRIER", "Lỗi Giao vận", "Yêu cầu hãng giao vận bồi thường"],
                            ["DESIGNER_TEECRAFT", "Lỗi Bản quyền", "Hoàn 100% - Truy thu hoa hồng"],
                            ["CUSTOMER", "Phía Khách hàng", "Từ chối đổi ý hoặc thu phí gửi lại"],
                          ] as const
                        ).map(([code, title, desc]) => (
                          <button
                            key={code}
                            type="button"
                            disabled={isClosedTicket}
                            className={faultParty === code ? "active" : ""}
                            onClick={() => !isClosedTicket && setFaultParty(code)}
                          >
                            <b>{title}</b>
                            <small>{desc}</small>
                          </button>
                        ))}
                      </div>
                    </>
                  );
                })()}
            </div>

            <label>
              Ghi chú xử lý / Lý do từ chối (Bắt buộc nếu từ chối)
              <textarea
                value={note}
                disabled={!["Mới gửi", "Đang xét duyệt"].includes(current.status)}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Nhập lý do từ chối hoặc ghi chú đối soát công nợ..."
              />
            </label>

            {(current.status === "Mới gửi" || current.status === "Đang xét duyệt") && (
              <div className="return-actions">
                <button
                  className="reject-button"
                  disabled={!note.trim()}
                  onClick={handleReject}
                >
                  Từ chối (Bắt buộc lý do)
                </button>
                <button className="approve-button" onClick={handleApprove}>
                  <Icon name="check" size={16} />{" "}
                  {current.solution === "Hoàn tiền" ? "Phê duyệt hoàn tiền VNPay" : "Phê duyệt in lại áo"}
                </button>
              </div>
            )}

            {current.refundStatus === "Hoàn tiền lỗi" && (
              <div className="p3-conflict-box" style={{ marginTop: 12 }}>
                <b>Cảnh báo: Giao dịch hoàn tiền VNPay chưa thành công</b>
                <p style={{ margin: "6px 0 10px" }}>
                  Khi thử lại, hệ thống giữ nguyên mã giao dịch chống trùng ({current.idempotencyKey}) để đảm bảo không bao giờ hoàn tiền 2 lần cho khách.
                </p>
                <button className="primary" style={{ margin: 0 }} onClick={handleRetryVNPayRefund}>
                  Thử lại hoàn tiền VNPay
                </button>
              </div>
            )}

            {current.status === "Đang hoàn tiền" && current.refundStatus !== "Hoàn tiền lỗi" && (
              <div className="refund-status">
                <Icon name="clock" size={17} />
                <span>
                  <b>Đang chờ cổng thanh toán xác nhận</b>
                  Mã tham chiếu: {current.idempotencyKey}
                </span>
                <button className="outline" onClick={handleClose}>
                  Xác nhận đã hoàn tiền
                </button>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
