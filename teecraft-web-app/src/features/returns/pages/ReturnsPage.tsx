import { useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { View } from "../../../app/navigation";
import type { StoreOrder } from "../../../domain/order";
import type { ReturnRequest, ReturnStatus } from "../../../domain/return-request";
import { returnStatusClass } from "../../../domain/status";
import { Icon } from "../../../components/ui/Icon";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import { createReturnRequest } from "../../../services/return.service";
import { ShopeeBuyerShell } from "../../storefront/components/ShopeeBuyerShell";

const REASON_OPTIONS = [
  { code: "PRINT_DEFECT", label: "Lỗi in ấn / lệch khung hình / lem mực" },
  { code: "WRONG_ITEM_SIZE_COLOR", label: "Giao sai size hoặc màu so với đơn đặt" },
  { code: "FABRIC_DAMAGE", label: "Áo bị rách, bẩn hoặc hư hỏng khi vận chuyển" },
  { code: "WRONG_SIZE_BY_CUSTOMER", label: "Đổi ý hoặc chọn nhầm size khi đặt" },
] as const;

const TRACK_STAGES = [
  { key: 1, title: "Gửi yêu cầu" },
  { key: 2, title: "Đang kiểm tra" },
  { key: 3, title: "Đã phê duyệt" },
  { key: 4, title: "Đang hoàn tiền / In lại" },
  { key: 5, title: "Hoàn tất" },
] as const;

function resolveStageIndex(status: ReturnStatus): number {
  switch (status) {
    case "Mới gửi":
      return 1;
    case "Đang xét duyệt":
      return 2;
    case "Đã duyệt":
      return 3;
    case "Đang hoàn tiền":
      return 4;
    case "Đã hoàn tiền":
    case "Đã đóng":
      return 5;
    case "Từ chối":
      return -1;
    default:
      return 1;
  }
}

export function Returns({
  orders,
  requests,
  setRequests,
  setView,
}: {
  orders: StoreOrder[];
  requests: ReturnRequest[];
  setRequests: Dispatch<SetStateAction<ReturnRequest[]>>;
  setView: (v: View) => void;
}) {
  const [activeTab, setActiveTab] = useState<"create" | "track">(
    requests.length > 0 ? "track" : "create",
  );
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);

  const [uploadedName, setUploadedName] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState(orders[3]?.id || orders[0]?.id || "");
  const selectedOrder = orders.find((order) => order.id === selectedOrderId) || orders[0];

  const [selectedItemName, setSelectedItemName] = useState(
    selectedOrder?.lines[0]
      ? `${selectedOrder.lines[0].name} (${selectedOrder.lines[0].color} / ${selectedOrder.lines[0].size})`
      : "",
  );
  const [reasonCode, setReasonCode] = useState<string>("PRINT_DEFECT");
  const [detail, setDetail] = useState("");
  const [solution, setSolution] = useState<"Hoàn tiền" | "In lại áo mới">("Hoàn tiền");
  const [refundMethod, setRefundMethod] = useState("Hoàn về ví / thẻ thanh toán ban đầu");
  const [formError, setFormError] = useState("");
  const [submittedRequest, setSubmittedRequest] = useState<ReturnRequest | null>(null);

  const selectedReasonLabel =
    REASON_OPTIONS.find((opt) => opt.code === reasonCode)?.label || "Lỗi sản phẩm";
  const isRemorseWarning = reasonCode === "WRONG_SIZE_BY_CUSTOMER";

  const handleOrderChange = (nextOrderId: string) => {
    setSelectedOrderId(nextOrderId);
    const nextOrder = orders.find((o) => o.id === nextOrderId);
    if (nextOrder?.lines[0]) {
      setSelectedItemName(
        `${nextOrder.lines[0].name} (${nextOrder.lines[0].color} / ${nextOrder.lines[0].size})`,
      );
    }
  };

  const submitRequest = () => {
    if (!selectedOrder || !detail.trim() || !uploadedName) {
      setFormError(
        "Vui lòng nhập mô tả tình trạng và tải lên ít nhất 1 ảnh/video bằng chứng.",
      );
      return;
    }
    const request = createReturnRequest({
      order: selectedOrder,
      requests,
      itemName: selectedItemName,
      reasonCode,
      reason: selectedReasonLabel,
      detail,
      solution: solution === "Hoàn tiền" ? "Hoàn tiền" : "In lại (Reprint)",
      refundMethod,
      evidenceName: uploadedName,
    });
    setRequests((current) => [request, ...current]);
    setSubmittedRequest(request);
    setFormError("");
    setDetail("");
    setUploadedName("");
    setWizardStep(1);
  };

  if (submittedRequest) {
    return (
      <main className="success-page">
        <div className="success-icon">
          <Icon name="check" size={34} />
        </div>
        <p>Đã tiếp nhận hồ sơ đổi/trả</p>
        <h1>Yêu cầu {submittedRequest.code} đã được gửi thành công</h1>
        <span>
          Đơn hàng <b>{submittedRequest.orderId}</b> · Sản phẩm:{" "}
          <b>{submittedRequest.itemName || "Trong đơn"}</b> · Trạng thái:{" "}
          <b>{submittedRequest.status}</b>.
        </span>
        <button
          className="outline"
          onClick={() => {
            setSubmittedRequest(null);
            setActiveTab("track");
          }}
        >
          Theo dõi tiến trình xử lý
        </button>
      </main>
    );
  }

  return (
    <ShopeeBuyerShell activeView="returns" setView={setView}>
      <div className="tc-sh-card-intro">
        <h1>Yêu cầu Đổi/Trả &amp; Theo dõi Hoàn tiền</h1>
        <span>
          Áp dụng trong <b>7 ngày</b> kể từ lúc nhận hàng đối với lỗi in ấn, sai mẫu hoặc hư hỏng
          vận chuyển.
        </span>
      </div>

      <div className="tc-sh-tabs-bar" style={{ marginBottom: 14 }}>
        <button
          className={activeTab === "track" ? "active" : ""}
          onClick={() => setActiveTab("track")}
        >
          Hồ sơ Đổi/Trả của tôi ({requests.length})
        </button>
        <button
          className={activeTab === "create" ? "active" : ""}
          onClick={() => setActiveTab("create")}
        >
          + Tạo yêu cầu đổi/trả mới
        </button>
      </div>

      {activeTab === "track" ? (
        <section className="tc-ret-track-list">
          {requests.length === 0 ? (
            <div className="admin-surface" style={{ padding: 36, textAlign: "center" }}>
              <b>Bạn chưa có yêu cầu đổi/trả nào</b>
              <p style={{ color: "var(--color-text-secondary)", fontSize: 13 }}>
                Nếu đơn hàng gặp lỗi in hoặc hư hại vận chuyển, hãy tạo yêu cầu mới để được hỗ trợ ngay.
              </p>
              <button className="primary" onClick={() => setActiveTab("create")}>
                Tạo yêu cầu ngay
              </button>
            </div>
          ) : (
            requests.map((request) => {
              const stageIdx = resolveStageIndex(request.status);
              const isRejected = request.status === "Từ chối";
              return (
                <article className="tc-ret-stage-card" key={request.id}>
                  <div className="tc-ret-card-head">
                    <div>
                      <span className="tc-ret-code">
                        {request.code} · Đơn {request.orderId} · {request.date}
                      </span>
                      <h3>{request.itemName || request.reason}</h3>
                      <p className="tc-ret-sub">
                        {request.reason} · Hình thức: <b>{request.solution === "Hoàn tiền" ? "Hoàn tiền" : "In lại áo mới"}</b>
                      </p>
                    </div>
                    <StatusBadge className={returnStatusClass(request.status)}>
                      {request.status}
                    </StatusBadge>
                  </div>

                  {/* Visual 5-Stage Progress Bar */}
                  {isRejected ? (
                    <div className="tc-ret-rejected-box">
                      <Icon name="alert" size={18} />
                      <div>
                        <b>Hồ sơ không đủ điều kiện áp dụng chính sách đổi/trả</b>
                        <p>{request.adminReason || "Không thuộc phạm vi lỗi sản xuất hoặc vận chuyển."}</p>
                      </div>
                    </div>
                  ) : (
                    <div className="tc-ret-stepper" aria-label="Các giai đoạn xử lý đổi trả">
                      {TRACK_STAGES.map((st, idx) => {
                        const done = stageIdx > st.key || stageIdx === 5;
                        const current = stageIdx === st.key && stageIdx !== 5;
                        return (
                          <div
                            key={st.key}
                            className={`tc-ret-step ${done ? "done" : ""} ${current ? "current" : ""}`}
                          >
                            <div className="tc-ret-step-dot">
                              {done ? <Icon name="check" size={12} /> : st.key}
                            </div>
                            <span>{st.title}</span>
                            {idx < TRACK_STAGES.length - 1 && <div className="tc-ret-step-line" />}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {(request.adminReason || request.refundStatus) && !isRejected && (
                    <div className="tc-ret-note-bar">
                      {request.refundStatus && (
                        <b>Trạng thái hoàn tiền: {request.refundStatus} · </b>
                      )}
                      <span>
                        {request.adminReason ||
                          request.refundMethod ||
                          "Hệ thống đang tiếp tục xử lý ở bước kế tiếp."}
                      </span>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>
      ) : (
        <section className="tc-ret-wizard-wrap">
          <div className="tc-alert-banner warning" style={{ marginBottom: 18 }}>
            <Icon name="alert" size={18} />
            <div>
              <b>Chính sách bảo hành áo thun in theo yêu cầu (7 ngày)</b>
              <p>
                Hỗ trợ 100% với lỗi in ấn, giao sai mẫu hoặc rách hỏng do vận chuyển. Không áp dụng đổi ý hoặc chọn nhầm size.
              </p>
            </div>
          </div>

          {/* Wizard Step Indicator */}
          <div className="tc-ret-wizard-steps">
            {[
              [1, "Chọn đơn & Sản phẩm"],
              [2, "Lý do & Bằng chứng"],
              [3, "Phương án & Gửi"],
            ].map(([num, title]) => (
              <button
                key={num}
                type="button"
                className={wizardStep === num ? "active" : wizardStep > (num as number) ? "done" : ""}
                onClick={() => setWizardStep(num as 1 | 2 | 3)}
              >
                <span>0{num}</span>
                <b>{title}</b>
              </button>
            ))}
          </div>

          <div className="admin-surface" style={{ padding: 26, borderRadius: "var(--radius-md)" }}>
            {wizardStep === 1 && (
              <div>
                <h2 style={{ margin: "0 0 14px", fontSize: 17 }}>Bước 1: Chọn đơn hàng & sản phẩm gặp sự cố</h2>
                <div className="form-grid">
                  <label>
                    Đơn hàng của bạn (trong 7 ngày)
                    <select
                      value={selectedOrderId}
                      onChange={(event) => handleOrderChange(event.target.value)}
                    >
                      {orders.map((order) => (
                        <option value={order.id} key={order.id}>
                          {order.id} · {order.status} · {order.value}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Sản phẩm cần hỗ trợ
                    <select
                      value={selectedItemName}
                      onChange={(event) => setSelectedItemName(event.target.value)}
                    >
                      {selectedOrder?.lines.map((line) => {
                        const label = `${line.name} (${line.color} / ${line.size})`;
                        return (
                          <option value={label} key={label}>
                            {label} · SL {line.quantity}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                </div>
                <div className="tc-wizard-footer" style={{ marginTop: 22 }}>
                  <span />
                  <button className="primary" style={{ margin: 0 }} onClick={() => setWizardStep(2)}>
                    Tiếp theo: Lý do & Bằng chứng <Icon name="arrow" size={15} />
                  </button>
                </div>
              </div>
            )}

            {wizardStep === 2 && (
              <div>
                <h2 style={{ margin: "0 0 14px", fontSize: 17 }}>Bước 2: Chọn lý do & Tải ảnh bằng chứng</h2>
                <div className="reason-grid">
                  {REASON_OPTIONS.map((option) => (
                    <label key={option.code}>
                      <input
                        type="radio"
                        name="reason"
                        checked={reasonCode === option.code}
                        onChange={() => setReasonCode(option.code)}
                      />{" "}
                      {option.label}
                    </label>
                  ))}
                </div>

                {isRemorseWarning && (
                  <div className="tc-alert-banner danger" style={{ marginTop: 12 }}>
                    <Icon name="alert" size={16} />
                    <span>
                      Trường hợp đổi ý hoặc chọn nhầm size không thuộc phạm vi hỗ trợ đổi trả miễn phí.
                    </span>
                  </div>
                )}

                <div style={{ marginTop: 16 }}>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                    Mô tả vị trí lỗi *
                  </label>
                  <textarea
                    value={detail}
                    onChange={(event) => setDetail(event.target.value)}
                    placeholder="Ví dụ: Hình in lệch sang trái 3cm, hoặc tem áo ghi size L khác đơn..."
                    rows={3}
                    style={{ width: "100%", padding: 12, borderRadius: 10, border: "1px solid var(--color-border)" }}
                  />
                </div>

                <div
                  className={`upload-zone ${uploadedName ? "uploaded" : ""}`}
                  style={{ marginTop: 14, minHeight: 140 }}
                  onClick={() => setUploadedName("anh-chup-ro-san-pham-loi.jpg")}
                >
                  <Icon name={uploadedName ? "check" : "upload"} size={28} />
                  <h3>{uploadedName ? `Đã đính kèm: ${uploadedName}` : "Tải ảnh / video chụp sản phẩm (Bắt buộc)"}</h3>
                  <p>Chụp rõ toàn bộ áo, tem cổ và vị trí lỗi để được duyệt nhanh trong 24 giờ.</p>
                </div>

                <div className="tc-wizard-footer" style={{ marginTop: 22 }}>
                  <button className="outline" onClick={() => setWizardStep(1)}>
                    Quay lại Bước 1
                  </button>
                  <button className="primary" style={{ margin: 0 }} onClick={() => setWizardStep(3)}>
                    Tiếp theo: Chọn phương án <Icon name="arrow" size={15} />
                  </button>
                </div>
              </div>
            )}

            {wizardStep === 3 && (
              <div>
                <h2 style={{ margin: "0 0 14px", fontSize: 17 }}>Bước 3: Chọn phương án xử lý & Xác nhận gửi</h2>
                <div className="return-solution">
                  <label>
                    <input
                      type="radio"
                      checked={solution === "Hoàn tiền"}
                      onChange={() => setSolution("Hoàn tiền")}
                    />{" "}
                    Hoàn tiền về ví / thẻ ban đầu
                  </label>
                  <label>
                    <input
                      type="radio"
                      checked={solution === "In lại áo mới"}
                      onChange={() => setSolution("In lại áo mới")}
                    />{" "}
                    In lại & gửi áo mới miễn phí
                  </label>
                </div>

                {solution === "Hoàn tiền" && (
                  <label style={{ display: "block", marginTop: 14, fontSize: 13, fontWeight: 700 }}>
                    Kênh nhận hoàn tiền
                    <select
                      value={refundMethod}
                      onChange={(e) => setRefundMethod(e.target.value)}
                      style={{ width: "100%", marginTop: 6, height: 42, borderRadius: 10, border: "1px solid var(--color-border)", padding: "0 12px" }}
                    >
                      <option>Hoàn về ví / thẻ thanh toán ban đầu</option>
                      <option>Chuyển khoản ngân hàng định danh</option>
                    </select>
                  </label>
                )}

                <div className="p3-preflight-card" style={{ marginTop: 16 }}>
                  <b>Tóm tắt hồ sơ trước khi gửi</b>
                  <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--color-text-secondary)" }}>
                    Đơn <b>{selectedOrderId}</b> · {selectedItemName} · Lý do: <b>{selectedReasonLabel}</b> · Bằng chứng: <b>{uploadedName || "Chưa tải ảnh"}</b>
                  </p>
                </div>

                {formError && (
                  <div className="tc-alert-banner danger" style={{ marginTop: 12 }}>
                    <Icon name="alert" size={16} />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="tc-wizard-footer" style={{ marginTop: 22 }}>
                  <button className="outline" onClick={() => setWizardStep(2)}>
                    Quay lại Bước 2
                  </button>
                  <button className="primary" style={{ margin: 0 }} onClick={submitRequest}>
                    Gửi yêu cầu đổi/trả <Icon name="check" size={15} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </ShopeeBuyerShell>
  );
}
