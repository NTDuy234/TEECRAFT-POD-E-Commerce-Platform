import { useEffect, useState } from "react";
import type { View } from "../../../app/navigation";
import type { StoreOrder } from "../../../domain/order";
import type { ReturnRequest } from "../../../domain/return-request";
import { formatPrice } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { Input } from "../../../components/ui/Input";
import {
  ApiClientError,
  type ApiTrackingVerifyResponse,
  fetchOrderTimelineApi,
  requestTrackingOtpApi,
  verifyTrackingOtpApi,
} from "../../../services/api.client";
import { ShopeeBuyerShell } from "../../storefront/components/ShopeeBuyerShell";
import { cleanTimelineNote, humanizeStatusOrEnum } from "../../../utils/display";

export function Tracking({
  setView,
  orders,
  returnRequests,
  demoMode = false,
  backendOnline = false,
  loggedIn = false,
  prefill,
  onConsumePrefill,
}: {
  setView: (view: View) => void;
  orders: StoreOrder[];
  returnRequests: ReturnRequest[];
  demoMode?: boolean;
  backendOnline?: boolean;
  loggedIn?: boolean;
  prefill?: { orderCode?: string; email?: string } | null;
  onConsumePrefill?: () => void;
}) {
  const [orderCode, setOrderCode] = useState(orders[0]?.id || "");
  const [email, setEmail] = useState(orders[0]?.email || "");
  const [step, setStep] = useState<"lookup" | "otp" | "locked" | "timeline">("lookup");
  const [otp, setOtp] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [otpError, setOtpError] = useState("");
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(300);
  const [resendCooldown, setResendCooldown] = useState(60);
  const [lockSecondsLeft, setLockSecondsLeft] = useState(900);
  const [usingRealOtp, setUsingRealOtp] = useState(false);
  const [liveData, setLiveData] = useState<Omit<ApiTrackingVerifyResponse, "verified"> | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);

  const openOwnerTimeline = async (targetOrder: StoreOrder) => {
    setOrderCode(targetOrder.id);
    setEmail(targetOrder.email || email);
    setLookupError("");
    setOtpError("");
    if (targetOrder.apiOrderId && backendOnline) {
      try {
        const timelineRes = await fetchOrderTimelineApi(targetOrder.apiOrderId);
        setLiveData(timelineRes);
        setStep("timeline");
        return;
      } catch (err) {
        setLookupError(
          err instanceof ApiClientError ? err.message : "Không thể tải tiến trình đơn hàng.",
        );
        return;
      }
    }
    setLiveData(null);
    setStep("timeline");
  };

  useEffect(() => {
    if (prefill?.orderCode || prefill?.email) {
      if (prefill.orderCode) setOrderCode(prefill.orderCode);
      if (prefill.email) setEmail(prefill.email);
      setLookupError("");
      setOtpError("");
      const normCode = (prefill.orderCode || "").replace(/^#/, "").trim().toLowerCase();
      const matched = normCode
        ? orders.find((o) => o.id.replace(/^#/, "").trim().toLowerCase() === normCode)
        : undefined;
      onConsumePrefill?.();
      if (matched && matched.apiOrderId && backendOnline) {
        void openOwnerTimeline(matched);
      } else {
        setStep("lookup");
      }
    }
  }, [prefill, onConsumePrefill, orders, backendOnline]);

  useEffect(() => {
    if (loggedIn && step === "lookup" && !prefill && orders.length > 0 && !lookupError) {
      void openOwnerTimeline(orders[0]);
    }
  }, [loggedIn, step, prefill, orders, lookupError]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (step === "otp") {
        setOtpSecondsLeft((s) => (s > 0 ? s - 1 : 0));
        setResendCooldown((s) => (s > 0 ? s - 1 : 0));
      }
      if (step === "locked") {
        setLockSecondsLeft((s) => (s > 0 ? s - 1 : 0));
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [step]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const trackedOrder = orders.find(
    (order) =>
      order.id.replace("#", "").toLowerCase() === orderCode.replace("#", "").trim().toLowerCase() &&
      (!email.trim() || order.email.trim().toLowerCase() === email.trim().toLowerCase()),
  );

  const trackingSteps = [
    ["Đã đặt", "Đơn hàng được tạo và tiếp nhận thành công."],
    ["Đã duyệt", "Mẫu thiết kế hợp lệ, đơn được duyệt chuyển sang xưởng."],
    ["Đang sản xuất", "Xưởng in đang tiến hành in ấn và kiểm tra chất lượng."],
    ["Đã đóng gói", "Áo hoàn thiện đã được đóng gói sẵn sàng bàn giao đơn vị vận chuyển."],
    [
      "Đang giao",
      liveData?.shipment?.tracking_number || trackedOrder?.trackingCode
        ? `Đơn vị ${humanizeStatusOrEnum(liveData?.shipment?.carrier_code || trackedOrder?.carrierName || "TeeCraft Express")} đang vận chuyển - Mã vận đơn: ${liveData?.shipment?.tracking_number || trackedOrder?.trackingCode}`
        : "Đơn hàng đã bàn giao cho đơn vị vận chuyển TeeCraft Express.",
    ],
    ["Hoàn tất", "Giao hàng thành công. Mở thời hạn hỗ trợ đổi trả trong 7 ngày."],
  ];

  const mappedIdx = (() => {
    const rawStatus = liveData?.order.status || trackedOrder?.status;
    switch (rawStatus) {
      case "Mới tạo":
      case "Chờ thanh toán":
      case "Created":
      case "PendingPayment":
        return 0;
      case "Đã duyệt":
      case "Chờ sản xuất":
      case "Approved":
        return 1;
      case "Đang in":
      case "Đang sản xuất":
      case "InProduction":
        return 2;
      case "Đã đóng gói":
      case "Packed":
        return 3;
      case "Đang giao":
      case "Đang vận chuyển":
      case "Shipping":
        return 4;
      case "Hoàn tất":
      case "Giao thành công":
      case "Completed":
        return 5;
      default:
        return 1;
    }
  })();

  const displayDate = liveData
    ? new Date(liveData.order.createdAt).toLocaleString("vi-VN")
    : trackedOrder?.date || "Hôm nay";

  const linkedReturns = returnRequests.filter(
    (request) =>
      request.orderId.replace(/^#/, "") ===
      (liveData?.order.orderCode || trackedOrder?.id || "").replace(/^#/, ""),
  );

  const handleDirectOwnerTimeline = async () => {
    if (!trackedOrder?.apiOrderId || !backendOnline) return;
    setLookupError("");
    try {
      const timelineRes = await fetchOrderTimelineApi(trackedOrder.apiOrderId);
      setLiveData(timelineRes);
      setStep("timeline");
    } catch (err) {
      setLookupError(
        err instanceof ApiClientError ? err.message : "Không thể tải tiến trình đơn hàng.",
      );
    }
  };

  const handleSendOtp = async () => {
    if (sendingOtp) return;
    setLookupError("");
    setOtpError("");
    setOtp("");
    setFailedAttempts(0);

    if (backendOnline) {
      setSendingOtp(true);
      try {
        await requestTrackingOtpApi(orderCode, email);
        setUsingRealOtp(true);
        setOtpSecondsLeft(300);
        setResendCooldown(60);
        setStep("otp");
        return;
      } catch (err) {
        if (err instanceof ApiClientError) {
          if (err.status === 423) {
            setLockSecondsLeft(900);
            setStep("locked");
            return;
          }
          setLookupError(err.message);
          return;
        }
      } finally {
        setSendingOtp(false);
      }
    }

    if (!trackedOrder) {
      setLookupError("Không tìm thấy đơn hàng khớp với mã đơn và email này.");
      return;
    }
    setUsingRealOtp(false);
    setLiveData(null);
    setOtpSecondsLeft(300);
    setResendCooldown(60);
    setStep("otp");
  };

  const handleVerifyOtp = async () => {
    if (otpSecondsLeft === 0) {
      setOtpError("Mã OTP đã hết hạn (5 phút), vui lòng bấm Gửi lại OTP.");
      return;
    }

    if (usingRealOtp || backendOnline) {
      try {
        const res = await verifyTrackingOtpApi(orderCode, email, otp);
        setLiveData(res);
        setOtpError("");
        setStep("timeline");
        return;
      } catch (err) {
        if (err instanceof ApiClientError) {
          if (err.status === 423) {
            setFailedAttempts(5);
            setLockSecondsLeft(900);
            setStep("locked");
            return;
          }
          setOtpError(err.message);
          return;
        }
      }
    }

    // Offline local fallback only
    if (!backendOnline && otp === "123456") {
      setOtpError("");
      setStep("timeline");
      return;
    }
    const nextFail = failedAttempts + 1;
    setFailedAttempts(nextFail);
    if (nextFail >= 5) {
      setLockSecondsLeft(900);
      setStep("locked");
      return;
    }
    setOtpError(`Mã OTP không chính xác. Bạn còn ${5 - nextFail} lần thử trước khi bị khóa 15 phút.`);
  };

  return (
    <ShopeeBuyerShell activeView="tracking" setView={setView}>
      {!loggedIn && step !== "timeline" && (
        <div className="tc-sh-card-intro">
          <h1>Theo dõi hành trình đơn hàng</h1>
          <span>
            Nhập mã đơn hàng và email đặt hàng, sau đó xác thực OTP 6 số để xem chi tiết hành trình
            đơn hàng.
          </span>
        </div>
      )}

      {loggedIn && step === "lookup" && orders.length === 0 && (
        <section className="tc-sh-empty-card">
          <Icon name="orders" size={40} />
          <b>Chưa có đơn hàng nào để theo dõi</b>
          <span>Hãy đặt sản phẩm đầu tiên để theo dõi hành trình sản xuất và giao vận tại đây.</span>
          <button
            type="button"
            className="add-main"
            style={{ marginTop: 8 }}
            onClick={() => setView("products")}
          >
            Khám phá sản phẩm
          </button>
        </section>
      )}

      {loggedIn && step === "lookup" && orders.length > 0 && (
        <section className="lookup-card">
          {lookupError ? (
            <div className="checkout-error">{lookupError}</div>
          ) : (
            <p style={{ margin: 0, color: "var(--color-text-secondary)" }}>
              Đang tải hành trình đơn hàng gần nhất...
            </p>
          )}
        </section>
      )}

      {!loggedIn && step === "lookup" && (
        <section className="lookup-card">
          <h2>Tra cứu bằng mã đơn &amp; OTP</h2>
          <label>
            Mã đơn hàng
            <Input
              value={orderCode}
              onChange={(e) => setOrderCode(e.target.value)}
              placeholder="VD: TC-2026-1840"
            />
          </label>
          <label>
            Email đặt hàng
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@example.com"
            />
          </label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              className="add-main"
              disabled={!orderCode.trim() || !email.trim() || sendingOtp}
              onClick={handleSendOtp}
            >
              {sendingOtp ? "Đang gửi OTP..." : "Nhận mã xác thực OTP"}
            </button>
            {trackedOrder?.apiOrderId && backendOnline && (
              <button
                type="button"
                className="outline"
                onClick={handleDirectOwnerTimeline}
              >
                Xem nhanh (Chủ đơn đã đăng nhập)
              </button>
            )}
          </div>
          {lookupError && <div className="checkout-error">{lookupError}</div>}
        </section>
      )}

      {step === "otp" && (
        <section className="lookup-card">
          <div className="tc-otp-head">
            <h2>Bước 2: Nhập mã xác thực OTP</h2>
            <span className={`tc-otp-timer ${otpSecondsLeft <= 60 ? "warn" : ""}`}>
              Hiệu lực: {formatTimer(otpSecondsLeft)}
            </span>
          </div>
          <p>
            {usingRealOtp || backendOnline ? (
              <>
                Mã OTP 6 chữ số đã được gửi tới email <b>{email}</b>.
                {import.meta.env.DEV && (
                  <>
                    {" "}
                    (Môi trường dev: xem hộp thư tại <code>http://localhost:8025</code>).
                  </>
                )}
              </>
            ) : (
              <>
                Chế độ ngoại tuyến: nhập mã OTP đã cấp cho đơn <b>{orderCode}</b>.
              </>
            )}
          </p>
          <label>
            Mã OTP (6 chữ số)
            <input
              value={otp}
              maxLength={6}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
              placeholder="Nhập 6 chữ số OTP"
            />
          </label>
          {otpError && <div className="checkout-error">{otpError}</div>}
          <button className="add-main" disabled={otp.length !== 6} onClick={handleVerifyOtp}>
            Xác thực và xem Timeline
          </button>
          <div className="tc-otp-footer-actions">
            <button
              className="text-button"
              disabled={resendCooldown > 0 || sendingOtp}
              onClick={handleSendOtp}
            >
              {resendCooldown > 0 ? `Gửi lại OTP sau ${resendCooldown}s` : "Gửi lại mã OTP"}
            </button>
            {demoMode && (
              <button
                className="text-button"
                onClick={() => {
                  setFailedAttempts(5);
                  setLockSecondsLeft(900);
                  setStep("locked");
                }}
              >
                Mô phỏng sai ≥ 5 lần (Khóa 15p)
              </button>
            )}
            <button className="text-button" onClick={() => setStep("lookup")}>
              Đổi mã đơn
            </button>
          </div>
        </section>
      )}

      {step === "locked" && (
        <section className="lookup-card tc-otp-locked-card">
          <div className="tc-locked-icon">
            <Icon name="lock" size={28} />
          </div>
          <h2>Tra cứu tạm khóa 15 phút</h2>
          <p>
            Bạn đã nhập sai mã OTP <b>5 lần liên tiếp</b> cho đơn <b>{orderCode}</b>. Để bảo vệ
            thông tin cá nhân, chức năng tra cứu đơn này tạm khóa trong{" "}
            <b>{formatTimer(lockSecondsLeft)}</b>.
          </p>
          <div className="tc-alert-banner danger" style={{ marginTop: "12px" }}>
            <Icon name="alert" size={16} />
            <span>Trạng thái xác thực: Tạm khóa 15p - Vui lòng thử lại sau khi hết thời gian chờ.</span>
          </div>
          <button
            className="outline"
            style={{ marginTop: "16px", width: "100%" }}
            onClick={() => {
              setFailedAttempts(0);
              setStep("lookup");
            }}
          >
            Quay lại tra cứu đơn khác
          </button>
        </section>
      )}

      {step === "timeline" && (trackedOrder || liveData) && (
        <section className="tc-sh-tracking-wrap">
          <div className="tc-sh-track-topbar">
            <button
              type="button"
              className="tc-sh-back-link"
              onClick={() => (loggedIn ? setView("my-orders") : setStep("lookup"))}
            >
              ← TRỞ LẠI
            </button>
            <div className="tc-sh-track-meta">
              <span>MÃ ĐƠN HÀNG: {liveData?.order.orderCode || trackedOrder?.id}</span>
              <span className="tc-sh-status-sep">|</span>
              <strong>
                {cleanTimelineNote(liveData?.order.status || trackedOrder?.status || "").toUpperCase()}
              </strong>
            </div>
          </div>

          {loggedIn && orders.length > 1 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
                padding: "10px 14px",
                marginBottom: 14,
                background: "#f8fafc",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-sm)",
              }}
            >
              <label
                htmlFor="tracking-order-switcher"
                style={{ fontWeight: 600, fontSize: 13, margin: 0 }}
              >
                Chọn đơn hàng khác:
              </label>
              <select
                id="tracking-order-switcher"
                value={liveData?.order.orderCode || trackedOrder?.id || orders[0].id}
                onChange={(e) => {
                  const picked = orders.find((o) => o.id === e.target.value);
                  if (picked) void openOwnerTimeline(picked);
                }}
                style={{
                  minWidth: 260,
                  height: 36,
                  padding: "0 10px",
                  borderRadius: 6,
                  border: "1px solid var(--color-border)",
                  background: "#fff",
                }}
              >
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.id} — {cleanTimelineNote(o.status)} — {formatPrice(o.total)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="tc-sh-stepper">
            {trackingSteps.slice(0, 5).map((st, index) => {
              const isDone = index <= Math.min(mappedIdx, 4);
              const stepIcon = (["orders", "check", "factory", "bag", "truck"] as const)[index] || "check";
              return (
                <div key={st[0]} className={`tc-sh-step ${isDone ? "done" : ""}`}>
                  <div className="tc-sh-step-circle">
                    <Icon name={stepIcon} size={22} />
                  </div>
                  <b>{st[0]}</b>
                  <small>{isDone ? displayDate : "Đang chờ"}</small>
                </div>
              );
            })}
          </div>

          <div className="tc-sh-action-strip">
            <span>
              Vui lòng kiểm tra tình trạng áo trong vòng <b>7 ngày</b> kể từ khi nhận hàng nếu phát
              hiện lỗi in ấn hoặc vận chuyển.
            </span>
            <div className="tc-sh-action-stack">
              <button
                type="button"
                className="tc-sh-btn-primary"
                onClick={() => setView("my-orders")}
              >
                Quản lý Đơn mua
              </button>
              {mappedIdx >= 4 && (
                <button
                  type="button"
                  className="tc-sh-btn-outline"
                  onClick={() => setView("returns")}
                >
                  Yêu Cầu Trả Hàng / Hoàn Tiền
                </button>
              )}
            </div>
          </div>

          <div className="tc-sh-airmail-stripe" />

          <div className="tc-sh-track-columns">
            <div className="tc-sh-address-col">
              <h3>Địa Chỉ Nhận Hàng</h3>
              <b>{liveData?.order.recipientMasked.fullName || trackedOrder?.customer}</b>
              <p>{liveData?.order.recipientMasked.phone || trackedOrder?.phone}</p>
              <p>{trackedOrder?.address || liveData?.order.recipientMasked.province}</p>
            </div>

            <div className="tc-sh-timeline-col">
              <div className="tc-sh-carrier-head">
                <b>
                  {humanizeStatusOrEnum(
                    liveData?.shipment?.carrier_code || trackedOrder?.carrierName,
                  ) === "—"
                    ? "Đơn vị vận chuyển TeeCraft Express"
                    : humanizeStatusOrEnum(
                        liveData?.shipment?.carrier_code || trackedOrder?.carrierName,
                      )}
                </b>
                {(liveData?.shipment?.tracking_number || trackedOrder?.trackingCode) && (
                  <span>
                    Mã vận đơn:{" "}
                    {liveData?.shipment?.tracking_number || trackedOrder?.trackingCode}
                  </span>
                )}
              </div>

              {liveData ? (
                <div className="timeline tc-sh-vertical-log">
                  {[...liveData.timeline].reverse().map((ev, idx) => (
                    <div className="active" key={`${ev.stage}-${ev.at}-${idx}`}>
                      <i>
                        <Icon name="check" size={12} />
                      </i>
                      <span>
                        <b>{cleanTimelineNote(ev.status)}</b>
                        <small>{new Date(ev.at).toLocaleString("vi-VN")}</small>
                        <p>{cleanTimelineNote(ev.title)}</p>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="timeline tc-sh-vertical-log">
                  {[...trackingSteps].reverse().map((st, revIdx) => {
                    const origIdx = trackingSteps.length - 1 - revIdx;
                    const active = origIdx <= mappedIdx;
                    return (
                      <div className={active ? "active" : ""} key={st[0]}>
                        <i>{active ? <Icon name="check" size={12} /> : origIdx + 1}</i>
                        <span>
                          <b>{st[0]}</b>
                          <small>{active ? displayDate : "Dự kiến"}</small>
                          <p>{st[1]}</p>
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {liveData
            ? liveData.order.items.map((item) => {
                const matchedLine = trackedOrder?.lines.find(
                  (l) =>
                    l.name.trim().toLowerCase() === item.title_snapshot.trim().toLowerCase() ||
                    (l.color === item.color_snapshot && l.size === item.size_snapshot),
                );
                const thumbSrc = matchedLine?.image || "";
                return (
                  <div className="tracking-product" key={item.order_item_id}>
                    {thumbSrc ? (
                      <img src={thumbSrc} alt={item.title_snapshot} />
                    ) : (
                      <div
                        style={{
                          width: 62,
                          height: 72,
                          background: "#f1f5f9",
                          display: "grid",
                          placeItems: "center",
                          color: "#64748b",
                          borderRadius: 4,
                        }}
                      >
                        <Icon name="bag" size={20} />
                      </div>
                    )}
                    <span style={{ minWidth: 0 }}>
                      <b>{item.title_snapshot}</b>
                      <small>
                        {item.color_snapshot} / {item.size_snapshot} - Mã mẫu{" "}
                        {String(item.sku_snapshot || "").replace(/^TF-/i, "TC-")} - SL {item.quantity}
                      </small>
                    </span>
                    <strong style={{ whiteSpace: "nowrap" }}>
                      {formatPrice(Number(item.unit_price) * item.quantity)}
                    </strong>
                  </div>
                );
              })
            : trackedOrder?.lines.map((line) => (
                <div
                  className="tracking-product"
                  key={`${line.productId}-${line.color}-${line.size}`}
                >
                  <img src={line.image} alt={line.name} />
                  <span>
                    <b>{line.name}</b>
                    <small>
                      {line.color} / {line.size} - {line.printSide || "Mặt trước"} - SL{" "}
                      {line.quantity}
                    </small>
                  </span>
                  <strong>{formatPrice(line.unitPrice * line.quantity)}</strong>
                </div>
              ))}

          {linkedReturns.length > 0 && (
            <div className="tracking-return-status" style={{ margin: "16px 24px 0" }}>
              <div>
                <p>Hồ sơ Đổi/Trả liên kết</p>
                <h3>{linkedReturns[0].code}</h3>
              </div>
              <span>
                <b>{linkedReturns[0].status}</b>
                <small>
                  {linkedReturns[0].adminReason ||
                    `${linkedReturns[0].reason} - ${linkedReturns[0].solution}`}
                </small>
              </span>
            </div>
          )}
        </section>
      )}
    </ShopeeBuyerShell>
  );
}
