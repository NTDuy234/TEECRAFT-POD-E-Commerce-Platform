import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { FaultParty } from "../../../domain/finance";
import { RETURN_STATUSES, type ReturnRequest, type ReturnStatus } from "../../../domain/return-request";
import { formatPrice } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";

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
}: {
  returnRequests: ReturnRequest[];
  setReturnRequests: Dispatch<SetStateAction<ReturnRequest[]>>;
}) {
  const [statusFilter, setStatusFilter] = useState<"Tất cả" | ReturnStatus>("Tất cả");
  const [selectedId, setSelectedId] = useState<number>(returnRequests[0]?.id || 1);
  const [faultParty, setFaultParty] = useState<FaultParty>("FACTORY");
  const [note, setNote] = useState("");
  const [signedSec, setSignedSec] = useState(840);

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

  const selectRequest = (req: ReturnRequest) => {
    setSelectedId(req.id);
    setFaultParty(req.faultParty || "FACTORY");
    setNote(req.adminReason || "");
    setSignedSec(900);
  };

  const fmtTime = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;

  const handleReject = () => {
    if (!current || !note.trim()) return;
    setReturnRequests((prev) =>
      prev.map((r) =>
        r.id === current.id
          ? { ...r, status: "Từ chối", faultParty: "CUSTOMER", adminReason: note.trim() }
          : r,
      ),
    );
  };

  const handleApprove = () => {
    if (!current) return;
    const isRefund = current.solution === "Hoàn tiền";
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
                `Đã duyệt ${current.solution.toLowerCase()} · Trách nhiệm: ${FAULT_LABELS[faultParty]}.`,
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
  };

  return (
    <div className="p3-panel">
      <div className="dash-head admin-page-head">
        <div>
          <p>Hậu mãi & Hoàn tiền</p>
          <h1>Kiểm duyệt Đổi trả & Hoàn tiền</h1>
          <span>
            Xác minh ảnh/video bằng chứng, phân định trách nhiệm giữa các bên và thực hiện hoàn tiền an toàn qua cổng thanh toán.
          </span>
        </div>
      </div>

      <div className="p3-subtabs">
        {(["Tất cả", ...RETURN_STATUSES] as const).map((st) => (
          <button
            key={st}
            className={statusFilter === st ? "active" : ""}
            onClick={() => setStatusFilter(st)}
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
          {filtered.map((req) => (
            <article
              key={req.id}
              className={current?.id === req.id ? "active" : ""}
              onClick={() => selectRequest(req)}
            >
              <img src={req.image} alt={req.evidenceName} />
              <div>
                <span>
                  {req.code} · {req.date} {req.isDL07 ? "· Sự cố bản quyền" : ""}
                </span>
                <h3>{req.reason}</h3>
                <p>
                  {req.customer} · {req.orderId}
                </p>
              </div>
              <i className={`p3-badge ${returnBadgeClass(req.status)}`}>{req.status}</i>
            </article>
          ))}
        </section>

        {current && (
          <section className="admin-surface return-review">
            <div className={`p3-signed-bar ${signedSec === 0 ? "expired" : ""}`}>
              <span>
                <Icon name="lock" size={14} />{" "}
                {signedSec > 0
                  ? `Liên kết bảo mật xem bằng chứng còn hiệu lực: ${fmtTime(signedSec)}`
                  : "Liên kết xem ảnh bằng chứng đã hết hạn (15 phút)"}
              </span>
              <div style={{ display: "flex", gap: 6 }}>
                <button className="outline" onClick={() => setSignedSec(0)}>
                  Kiểm tra hết hạn
                </button>
                <button className="outline" onClick={() => setSignedSec(900)}>
                  Làm mới liên kết
                </button>
              </div>
            </div>

            {signedSec === 0 ? (
              <div className="p3-expired-stage" style={{ marginBottom: 16 }}>
                <Icon name="lock" size={24} />
                <b>Liên kết xem bằng chứng (15 phút) đã hết hạn</b>
                <small>Hệ thống tự động khóa truy cập để bảo vệ hình ảnh riêng tư của khách hàng.</small>
                <button className="primary" style={{ margin: 0 }} onClick={() => setSignedSec(900)}>
                  Cấp lại liên kết mới
                </button>
              </div>
            ) : (
              <div className="return-proof">
                <img src={current.image} alt={current.evidenceName} />
                <span>{current.evidenceName}</span>
              </div>
            )}

            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
              {current.isDL07 && (
                <i className="p3-badge takedown">Vi phạm bản quyền sau in · Miễn hạn 7 ngày</i>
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
              <div className="tc-fault-grid">
                {(
                  [
                    ["FACTORY", "Lỗi Xưởng in", "Hoàn khách · Trừ công nợ xưởng"],
                    ["CARRIER", "Lỗi Giao vận", "Yêu cầu hãng giao vận bồi thường"],
                    ["DESIGNER_TEECRAFT", "Lỗi Bản quyền", "Hoàn 100% · Truy thu hoa hồng"],
                    ["CUSTOMER", "Phía Khách hàng", "Từ chối đổi ý hoặc thu phí gửi lại"],
                  ] as const
                ).map(([code, title, desc]) => (
                  <button
                    key={code}
                    type="button"
                    className={faultParty === code ? "active" : ""}
                    onClick={() => setFaultParty(code)}
                  >
                    <b>{title}</b>
                    <small>{desc}</small>
                  </button>
                ))}
              </div>
            </div>

            <label>
              Ghi chú xử lý / Lý do từ chối (Bắt buộc nếu từ chối)
              <textarea
                value={note}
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
