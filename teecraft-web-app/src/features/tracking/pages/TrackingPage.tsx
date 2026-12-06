import { useEffect, useState } from "react";
import type { View } from "../../../app/navigation";
import type { StoreOrder } from "../../../domain/order";
import type { ReturnRequest } from "../../../domain/return-request";
import { formatPrice } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { Input } from "../../../components/ui/Input";

export function Tracking({
  setView,
  orders,
  returnRequests,
  demoMode = false,
}: {
  setView: (view: View) => void;
  orders: StoreOrder[];
  returnRequests: ReturnRequest[];
  demoMode?: boolean;
}) {
  const [orderCode, setOrderCode] = useState(orders[2]?.id || "#TC-2026-1840");
  const [email, setEmail] = useState(orders[2]?.email || "hamy@example.com");
  const [step, setStep] = useState<"lookup" | "otp" | "locked" | "timeline">("lookup");
  const [otp, setOtp] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [otpError, setOtpError] = useState("");
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(300);
  const [resendCooldown, setResendCooldown] = useState(60);
  const [lockSecondsLeft, setLockSecondsLeft] = useState(900);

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
      order.email.trim().toLowerCase() === email.trim().toLowerCase(),
  );

  const trackingSteps = [
    ["Đã đặt", "Đơn hàng được tạo và thanh toán thành công."],
    ["Đã duyệt", "Mẫu thiết kế hợp lệ, đơn được duyệt chuyển sang xưởng."],
    ["Đang sản xuất", "Xưởng in đang tiến hành in ấn và kiểm tra chất lượng."],
    ["Đã đóng gói", "Áo hoàn thiện đã được đóng gói sẵn sàng bàn giao 3PL."],
    [
      "Đang giao",
      trackedOrder?.trackingCode
        ? `Đơn vị ${trackedOrder.carrierName || "3PL"} đang vận chuyển · Mã vận đơn: ${trackedOrder.trackingCode}`
        : "Đơn hàng đã bàn giao cho đơn vị vận chuyển 3PL.",
    ],
    ["Hoàn tất", "Giao hàng thành công. Mở thời hạn hỗ trợ đổi trả trong 7 ngày."],
  ];

  const mappedIdx = (() => {
    switch (trackedOrder?.status) {
      case "Mới tạo":
      case "Chờ thanh toán":
        return 0;
      case "Đã duyệt":
      case "Chờ sản xuất":
        return 1;
      case "Đang in":
      case "Đang sản xuất":
        return 2;
      case "Đã đóng gói":
        return 3;
      case "Đang giao":
      case "Đang vận chuyển":
        return 4;
      case "Hoàn tất":
      case "Giao thành công":
        return 5;
      default:
        return 1;
    }
  })();

  const linkedReturns = returnRequests.filter((request) => request.orderId === trackedOrder?.id);

  const handleSendOtp = () => {
    if (!trackedOrder) {
      setLookupError("Không tìm thấy đơn hàng khớp với mã đơn và email này.");
      return;
    }
    setLookupError("");
    setOtpError("");
    setOtp("");
    setFailedAttempts(0);
    setOtpSecondsLeft(300);
    setResendCooldown(60);
    setStep("otp");
  };

  const handleVerifyOtp = () => {
    if (otpSecondsLeft === 0) {
      setOtpError("Mã OTP đã hết hạn (5 phút), vui lòng bấm Gửi lại OTP.");
      return;
    }
    if (otp === "123456") {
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
    <main className="service-page">
      <div className="service-intro">
        <p className="page-kicker">Tra cứu bảo mật bằng OTP</p>
        <h1>Theo dõi hành trình đơn hàng</h1>
        <span>
          Nhập Mã đơn hàng và Email đặt hàng để nhận mã xác thực OTP (hiệu lực 5 phút).
        </span>
      </div>

      {step === "lookup" && (
        <section className="lookup-card">
          <h2>Bước 1 · Nhập thông tin đơn hàng</h2>
          <label>
            Mã đơn hàng
            <Input
              value={orderCode}
              onChange={(e) => setOrderCode(e.target.value)}
              placeholder="#TC-2026-1840"
            />
          </label>
          <label>
            Email đặt hàng
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="hamy@example.com"
            />
          </label>
          <button
            className="add-main"
            disabled={!orderCode.trim() || !email.trim()}
            onClick={handleSendOtp}
          >
            Nhận mã xác thực OTP
          </button>
          {lookupError && <div className="checkout-error">{lookupError}</div>}
          <small style={{ color: "var(--color-text-secondary)", marginTop: "6px", display: "block" }}>
            Mã mẫu nhanh: <b>#TC-2026-1840</b> · Email: <b>hamy@example.com</b> (OTP mẫu: <b>123456</b>)
          </small>
        </section>
      )}

      {step === "otp" && (
        <section className="lookup-card">
          <div className="tc-otp-head">
            <h2>Bước 2 · Nhập mã xác thực OTP</h2>
            <span className={`tc-otp-timer ${otpSecondsLeft <= 60 ? "warn" : ""}`}>
              Hiệu lực: {formatTimer(otpSecondsLeft)}
            </span>
          </div>
          <p>
            Mã OTP gồm 6 chữ số đã được gửi tới email <b>{email}</b>. Nhập đúng <b>123456</b> để
            xem Timeline, hoặc nhập mã khác để thử cảnh báo sai / khóa 15 phút.
          </p>
          <label>
            Mã OTP (6 chữ số)
            <input
              value={otp}
              maxLength={6}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
              placeholder="Nhập 6 chữ số (OTP đúng: 123456)"
            />
          </label>
          {otpError && <div className="checkout-error">{otpError}</div>}
          <button className="add-main" disabled={otp.length !== 6} onClick={handleVerifyOtp}>
            Xác thực và xem Timeline
          </button>
          <div className="tc-otp-footer-actions">
            <button
              className="text-button"
              disabled={resendCooldown > 0}
              onClick={() => {
                setOtpSecondsLeft(300);
                setResendCooldown(60);
                setOtpError("");
              }}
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
            <span>Trạng thái xác thực: Tạm khóa 15p · Vui lòng thử lại sau khi hết thời gian chờ.</span>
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

      {step === "timeline" && trackedOrder && (
        <section className="tracking-result">
          <div className="tracking-head">
            <div>
              <small>Bước 3 · Timeline tiến độ đơn hàng</small>
              <h2>{trackedOrder.id}</h2>
              {trackedOrder.trackingCode && (
                <p style={{ color: "var(--brand-primary-ink)", fontWeight: 700, fontSize: "13px", marginTop: "4px" }}>
                  Mã vận đơn 3PL: {trackedOrder.trackingCode} ({trackedOrder.carrierName || "3PL"})
                </p>
              )}
            </div>
            <span>{trackedOrder.status}</span>
          </div>

          {trackedOrder.lines.map((line) => (
            <div className="tracking-product" key={`${line.productId}-${line.color}-${line.size}`}>
              <img src={line.image} alt={line.name} />
              <span>
                <b>{line.name}</b>
                <small>
                  {line.color} / {line.size} · {line.printSide || "Mặt trước"} · SL {line.quantity}
                </small>
              </span>
              <strong>{formatPrice(line.unitPrice * line.quantity)}</strong>
            </div>
          ))}

          <div className="timeline">
            {trackingSteps.map((st, index) => (
              <div className={index <= mappedIdx ? "active" : ""} key={st[0]}>
                <i>{index <= mappedIdx ? <Icon name="check" size={14} /> : index + 1}</i>
                <span>
                  <b>{st[0]}</b>
                  <small>{index <= mappedIdx ? trackedOrder.date : `Bước ${index + 1}`}</small>
                  <p>{st[1]}</p>
                </span>
              </div>
            ))}
          </div>

          {linkedReturns.length > 0 && (
            <div className="tracking-return-status">
              <div>
                <p>Hồ sơ Đổi/Trả liên kết</p>
                <h3>{linkedReturns[0].code}</h3>
              </div>
              <span>
                <b>{linkedReturns[0].status}</b>
                <small>
                  {linkedReturns[0].adminReason ||
                    `${linkedReturns[0].reason} · ${linkedReturns[0].solution}`}
                </small>
              </span>
            </div>
          )}

          <div className="tc-timeline-footer">
            <button className="outline" onClick={() => setView("returns")}>
              Yêu cầu Đổi/Trả & Hoàn tiền
            </button>
            <button className="primary dark" onClick={() => setView("my-orders")}>
              Quản lý Đơn của tôi
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
