import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, Dispatch, SetStateAction } from "react";
import type { View } from "../../../app/navigation";
import type { StoreOrder } from "../../../domain/order";
import type { ReturnRequest, ReturnStatus } from "../../../domain/return-request";
import { returnStatusClass } from "../../../domain/status";
import { Icon } from "../../../components/ui/Icon";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import { ApiClientError, submitReturnMultipartApi } from "../../../services/api.client";
import { createReturnRequest } from "../../../services/return.service";
import { ShopeeBuyerShell } from "../../storefront/components/ShopeeBuyerShell";
import { shortFileName } from "../../../utils/display";

const REASON_OPTIONS = [
  { code: "PRINT_DEFECT", label: "Lỗi in ấn / lệch khung hình / lem mực" },
  { code: "WRONG_ITEM_SIZE_COLOR", label: "Giao sai size hoặc màu so với đơn đặt" },
  { code: "FABRIC_DAMAGE", label: "Áo bị rách, bẩn hoặc hư hỏng khi vận chuyển" },
  { code: "WRONG_SIZE_BY_CUSTOMER", label: "Yêu cầu đổi size (trong 7 ngày, mẫu có sẵn)" },
  { code: "BUYER_REMORSE", label: "Đổi ý không muốn nhận hàng" },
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
  backendOnline = false,
  loggedIn = false,
  prefillOrderId = null,
  onConsumePrefill,
  onRefreshReturns,
}: {
  orders: StoreOrder[];
  requests: ReturnRequest[];
  setRequests: Dispatch<SetStateAction<ReturnRequest[]>>;
  setView: (v: View) => void;
  backendOnline?: boolean;
  loggedIn?: boolean;
  prefillOrderId?: string | null;
  onConsumePrefill?: () => void;
  onRefreshReturns?: () => Promise<void>;
}) {
  const eligibleOrders = useMemo(
    () => orders.filter((order) => order.status === "Hoàn tất"),
    [orders],
  );

  const [activeTab, setActiveTab] = useState<"create" | "track">(
    prefillOrderId ? "create" : requests.length > 0 ? "track" : "create",
  );
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);

  const [selectedOrderId, setSelectedOrderId] = useState(
    prefillOrderId || eligibleOrders[0]?.id || "",
  );
  const selectedOrder = eligibleOrders.find((order) => order.id === selectedOrderId) || eligibleOrders[0];

  const [selectedItemName, setSelectedItemName] = useState(
    selectedOrder?.lines[0]
      ? `${selectedOrder.lines[0].name} (${selectedOrder.lines[0].color} / ${selectedOrder.lines[0].size})`
      : "",
  );
  const [reasonCode, setReasonCode] = useState<string>("PRINT_DEFECT");
  const [detail, setDetail] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [filePreviews, setFilePreviews] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [solution, setSolution] = useState<"Hoàn tiền" | "In lại áo mới">("Hoàn tiền");
  const [refundMethod, setRefundMethod] = useState("Hoàn về ví / thẻ thanh toán ban đầu");
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedRequest, setSubmittedRequest] = useState<ReturnRequest | null>(null);

  useEffect(() => {
    if (prefillOrderId) {
      setActiveTab("create");
      setSelectedOrderId(prefillOrderId);
      const found = eligibleOrders.find((o) => o.id === prefillOrderId);
      if (found?.lines[0]) {
        setSelectedItemName(
          `${found.lines[0].name} (${found.lines[0].color} / ${found.lines[0].size})`,
        );
      }
      onConsumePrefill?.();
    }
  }, [prefillOrderId, eligibleOrders, onConsumePrefill]);

  useEffect(() => {
    if (!selectedOrder && eligibleOrders[0]) {
      setSelectedOrderId(eligibleOrders[0].id);
      if (eligibleOrders[0].lines[0]) {
        setSelectedItemName(
          `${eligibleOrders[0].lines[0].name} (${eligibleOrders[0].lines[0].color} / ${eligibleOrders[0].lines[0].size})`,
        );
      }
    }
  }, [eligibleOrders, selectedOrder]);

  useEffect(() => {
    const urls = selectedFiles.map((f) => URL.createObjectURL(f));
    setFilePreviews(urls);
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [selectedFiles]);

  const selectedReasonLabel =
    REASON_OPTIONS.find((opt) => opt.code === reasonCode)?.label || "Lỗi sản phẩm";
  const isRemorseWarning = reasonCode === "BUYER_REMORSE";
  const isSizeExchangeNotice = reasonCode === "WRONG_SIZE_BY_CUSTOMER";

  const handleOrderChange = (nextOrderId: string) => {
    setSelectedOrderId(nextOrderId);
    const nextOrder = eligibleOrders.find((o) => o.id === nextOrderId);
    if (nextOrder?.lines[0]) {
      setSelectedItemName(
        `${nextOrder.lines[0].name} (${nextOrder.lines[0].color} / ${nextOrder.lines[0].size})`,
      );
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = Array.from(e.target.files || []).slice(0, 5);
    if (chosen.length === 0) return;
    setSelectedFiles((prev) => [...prev, ...chosen].slice(0, 5));
    setFormError("");
    e.target.value = "";
  };

  const goNextFromStep1 = () => {
    setFormError("");
    if (!selectedOrder) {
      setFormError("Chỉ các đơn hàng đã Hoàn tất (trong 7 ngày) mới có thể tạo yêu cầu Đổi/Trả.");
      return;
    }
    setWizardStep(2);
  };

  const goNextFromStep2 = () => {
    setFormError("");
    if (detail.trim().length < 5) {
      setFormError("Vui lòng mô tả chi tiết tình trạng sản phẩm (tối thiểu 5 ký tự).");
      return;
    }
    if (selectedFiles.length === 0) {
      setFormError("Vui lòng chọn ít nhất 1 ảnh hoặc video bằng chứng thực tế từ thiết bị.");
      return;
    }
    setWizardStep(3);
  };

  const submitRequest = async () => {
    if (submitting) return;
    setFormError("");
    if (!selectedOrder || detail.trim().length < 5 || selectedFiles.length === 0) {
      setFormError("Vui lòng chọn đơn hàng hợp lệ, nhập mô tả lỗi và đính kèm ảnh/video bằng chứng.");
      return;
    }

    if (backendOnline && loggedIn && selectedOrder.apiOrderId) {
      setSubmitting(true);
      try {
        const fd = new FormData();
        fd.append("orderId", selectedOrder.apiOrderId);
        fd.append("reasonCode", reasonCode);
        fd.append("reasonDetail", detail.trim());
        fd.append("resolutionType", solution === "Hoàn tiền" ? "REFUND" : "REPRINT");
        selectedFiles.forEach((f) => fd.append("evidences", f));

        const res = await submitReturnMultipartApi(fd);
        await onRefreshReturns?.();
        setSubmittedRequest({
          id: Date.now(),
          code: `#RT-${res.returnRequestId.slice(0, 8).toUpperCase()}`,
          orderId: selectedOrder.id,
          itemName: selectedItemName,
          customer: selectedOrder.customer,
          phone: selectedOrder.phone,
          email: selectedOrder.email,
          reasonCode,
          reason: selectedReasonLabel,
          detail: detail.trim(),
          solution: solution === "Hoàn tiền" ? "Hoàn tiền" : "In lại (Reprint)",
          refundMethod,
          date: new Date().toLocaleDateString("vi-VN"),
          image: filePreviews[0] || selectedOrder.lines[0]?.image || "",
          evidenceName: `${selectedFiles.length} tệp bằng chứng đã tải lên`,
          status: "Đang xét duyệt",
        });
        setDetail("");
        setSelectedFiles([]);
        setWizardStep(1);
      } catch (err) {
        setFormError(
          err instanceof ApiClientError ? err.message : "Không thể gửi hồ sơ đổi/trả lên máy chủ.",
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Offline fallback
    const request = createReturnRequest({
      order: selectedOrder,
      requests,
      itemName: selectedItemName,
      reasonCode,
      reason: selectedReasonLabel,
      detail: detail.trim(),
      solution: solution === "Hoàn tiền" ? "Hoàn tiền" : "In lại (Reprint)",
      refundMethod,
      evidenceName: `${selectedFiles.length} tệp (${shortFileName(selectedFiles[0]?.name)})`,
    });
    setRequests((current) => [request, ...current]);
    setSubmittedRequest(request);
    setFormError("");
    setDetail("");
    setSelectedFiles([]);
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
          Đơn hàng <b>{submittedRequest.orderId}</b>Sản phẩm:{" "}
          <b>{submittedRequest.itemName || "Trong đơn"}</b>Trạng thái:{" "}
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
                        {request.code} - Đơn {request.orderId} - {request.date}
                      </span>
                      <h3>{request.itemName || request.reason}</h3>
                      <p className="tc-ret-sub">
                        {request.reason} - Hình thức:{" "}
                        <b>{request.solution === "Hoàn tiền" ? "Hoàn tiền" : "In lại áo mới"}</b>
                        {request.evidenceName && ` | ${shortFileName(request.evidenceName, 26)}`}
                      </p>
                    </div>
                    <StatusBadge className={returnStatusClass(request.status)}>
                      {request.status}
                    </StatusBadge>
                  </div>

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
                        <b>Trạng thái hoàn tiền: {request.refundStatus} - </b>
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
              <b>Chính sách bảo hành &amp; Đổi size trong 7 ngày</b>
              <p>
                Miễn phí in lại hoặc hoàn tiền 100% với lỗi in ấn, giao sai mẫu, rách hỏng vận
                chuyển. Hỗ trợ đổi size 1 lần trong 7 ngày cho mẫu có sẵn (chưa giặt, còn tem mác;
                khách thanh toán phí ship 2 chiều). Không áp dụng hoàn tiền vì đổi ý.
              </p>
            </div>
          </div>

          <div className="tc-ret-wizard-steps">
            {[
              [1, "Chọn đơn & Sản phẩm"],
              [2, "Lý do & Bằng chứng"],
              [3, "Phương án & Gửi"],
            ].map(([num, title]) => (
              <button
                key={num}
                type="button"
                className={
                  wizardStep === num ? "active" : wizardStep > (num as number) ? "done" : ""
                }
                onClick={() => {
                  const target = num as 1 | 2 | 3;
                  if (target === 1) setWizardStep(1);
                  else if (target === 2 && selectedOrder) setWizardStep(2);
                  else if (target === 3 && selectedOrder && detail.trim().length >= 5 && selectedFiles.length > 0) {
                    setWizardStep(3);
                  }
                }}
              >
                <span>0{num}</span>
                <b>{title}</b>
              </button>
            ))}
          </div>

          <div className="admin-surface" style={{ padding: 26, borderRadius: "var(--radius-md)" }}>
            {wizardStep === 1 && (
              <div>
                <h2 style={{ margin: "0 0 14px", fontSize: 17 }}>
                  Bước 1: Chọn đơn hàng & sản phẩm gặp sự cố
                </h2>
                {eligibleOrders.length === 0 ? (
                  <div className="tc-alert-banner info">
                    <Icon name="orders" size={18} />
                    <div>
                      <b>Chưa có đơn hàng nào đủ điều kiện đổi/trả</b>
                      <p>
                        Chỉ những đơn hàng ở trạng thái <b>Hoàn tất</b> (đã giao thành công trong 7
                        ngày) mới đủ điều kiện gửi yêu cầu đổi/trả. Nếu đơn đang chờ in, bạn có thể
                        hủy trực tiếp tại mục <b>Đơn Mua</b>.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="form-grid">
                    <label>
                      Đơn hàng hợp lệ (Hoàn tất trong 7 ngày)
                      <select
                        value={selectedOrderId}
                        onChange={(event) => handleOrderChange(event.target.value)}
                      >
                        {eligibleOrders.map((order) => (
                          <option value={order.id} key={order.id}>
                            {order.id} - {order.status} - {order.value}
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
                              {label} - SL {line.quantity}
                            </option>
                          );
                        })}
                      </select>
                    </label>
                  </div>
                )}

                {formError && (
                  <div className="tc-alert-banner danger" style={{ marginTop: 12 }}>
                    <Icon name="alert" size={16} />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="tc-wizard-footer" style={{ marginTop: 22 }}>
                  <button type="button" className="outline" onClick={() => setView("my-orders")}>
                    Xem Đơn của tôi
                  </button>
                  <button
                    className="primary"
                    style={{ margin: 0 }}
                    disabled={eligibleOrders.length === 0}
                    onClick={goNextFromStep1}
                  >
                    Tiếp theo: Lý do & Bằng chứng <Icon name="arrow" size={15} />
                  </button>
                </div>
              </div>
            )}

            {wizardStep === 2 && (
              <div>
                <h2 style={{ margin: "0 0 14px", fontSize: 17 }}>
                  Bước 2: Chọn lý do & Tải ảnh bằng chứng thực tế
                </h2>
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

                {isSizeExchangeNotice && (
                  <div className="tc-alert-banner info" style={{ marginTop: 12 }}>
                    <Icon name="orders" size={16} />
                    <span>
                      Đổi size trong 7 ngày: TeeCraft hỗ trợ đổi size 1 lần cho sản phẩm còn nguyên
                      tem mác, chưa qua sử dụng/giặt tẩy (khách hàng thanh toán phí vận chuyển 2
                      chiều). Vui lòng ghi rõ size mới muốn đổi bên dưới.
                    </span>
                  </div>
                )}

                {isRemorseWarning && (
                  <div className="tc-alert-banner danger" style={{ marginTop: 12 }}>
                    <Icon name="alert" size={16} />
                    <span>
                      Trường hợp đổi ý không muốn nhận hàng không thuộc phạm vi hỗ trợ hoàn tiền
                      miễn phí.
                    </span>
                  </div>
                )}

                <div style={{ marginTop: 16 }}>
                  <label style={{ display: "block", fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                    Mô tả vị trí lỗi (tối thiểu 5 ký tự) *
                  </label>
                  <textarea
                    value={detail}
                    onChange={(event) => {
                      setDetail(event.target.value);
                      setFormError("");
                    }}
                    placeholder="Ví dụ: Hình in lệch sang trái 3cm, hoặc tem áo ghi size L khác đơn..."
                    rows={3}
                    style={{
                      width: "100%",
                      padding: 12,
                      borderRadius: 10,
                      border: "1px solid var(--color-border)",
                    }}
                  />
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  onChange={handleFileChange}
                  style={{ display: "none" }}
                />

                <div
                  className={`upload-zone ${selectedFiles.length > 0 ? "uploaded" : ""}`}
                  style={{ marginTop: 14, minHeight: 140, cursor: "pointer" }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Icon name={selectedFiles.length > 0 ? "check" : "upload"} size={28} />
                  <h3>
                    {selectedFiles.length > 0
                      ? `Đã chọn ${selectedFiles.length} tệp bằng chứng (Bấm để thêm, tối đa 5)`
                      : "Chọn ảnh / video chụp sản phẩm từ thiết bị (Bắt buộc)"}
                  </h3>
                  <p>
                    Chụp rõ toàn bộ áo, tem cổ và vị trí lỗi để lưu trữ bảo mật và duyệt nhanh
                    trong 24 giờ.
                  </p>
                </div>

                {selectedFiles.length > 0 && (
                  <div
                    style={{
                      display: "flex",
                      gap: 10,
                      flexWrap: "wrap",
                      marginTop: 12,
                    }}
                  >
                    {selectedFiles.map((file, idx) => (
                      <div
                        key={`${file.name}-${idx}`}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "6px 10px",
                          border: "1px solid var(--color-border)",
                          borderRadius: 8,
                          background: "#fafafa",
                          fontSize: 12,
                        }}
                      >
                        {file.type.startsWith("image/") && filePreviews[idx] && (
                          <img
                            src={filePreviews[idx]}
                            alt={file.name}
                            style={{ width: 34, height: 34, objectFit: "cover", borderRadius: 6 }}
                          />
                        )}
                        <span>{file.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedFiles((prev) => prev.filter((_, i) => i !== idx))
                          }
                          style={{
                            border: 0,
                            background: "none",
                            color: "#dc2626",
                            cursor: "pointer",
                            fontWeight: 700,
                          }}
                          aria-label={`Xóa tệp ${file.name}`}
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {formError && (
                  <div className="tc-alert-banner danger" style={{ marginTop: 12 }}>
                    <Icon name="alert" size={16} />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="tc-wizard-footer" style={{ marginTop: 22 }}>
                  <button className="outline" onClick={() => setWizardStep(1)}>
                    Quay lại Bước 1
                  </button>
                  <button className="primary" style={{ margin: 0 }} onClick={goNextFromStep2}>
                    Tiếp theo: Chọn phương án <Icon name="arrow" size={15} />
                  </button>
                </div>
              </div>
            )}

            {wizardStep === 3 && (
              <div>
                <h2 style={{ margin: "0 0 14px", fontSize: 17 }}>
                  Bước 3: Chọn phương án xử lý & Xác nhận gửi
                </h2>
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
                      style={{
                        width: "100%",
                        marginTop: 6,
                        height: 42,
                        borderRadius: 10,
                        border: "1px solid var(--color-border)",
                        padding: "0 12px",
                      }}
                    >
                      <option>Hoàn về ví / thẻ thanh toán ban đầu</option>
                      <option>Chuyển khoản ngân hàng định danh</option>
                    </select>
                  </label>
                )}

                <div className="p3-preflight-card" style={{ marginTop: 16 }}>
                  <b>Tóm tắt hồ sơ trước khi gửi</b>
                  <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--color-text-secondary)" }}>
                    Đơn <b>{selectedOrder?.id}</b>{selectedItemName} - Lý do:{" "}
                    <b>{selectedReasonLabel}</b>Bằng chứng:{" "}
                    <b>{selectedFiles.map((f) => f.name).join(", ")}</b>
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
                  <button
                    className="primary"
                    style={{ margin: 0 }}
                    disabled={submitting}
                    onClick={submitRequest}
                  >
                    {submitting ? "Đang tải bằng chứng & gửi..." : "Gửi yêu cầu đổi/trả"}{" "}
                    <Icon name="check" size={15} />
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
