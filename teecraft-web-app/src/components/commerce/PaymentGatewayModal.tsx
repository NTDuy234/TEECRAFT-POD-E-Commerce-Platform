import { useEffect, useMemo, useState } from "react";
import { formatPrice } from "../../data/products.mock";
import { Icon } from "../ui/Icon";
import { Modal } from "../ui/Modal";

export type PaymentGatewaySession = {
  orderId: string;
  apiOrderId?: string;
  orderCode: string;
  amount: number;
  gateway: "VNPAY" | "MOMO" | "VIETQR";
  qrPayload?: string;
  paymentUrl?: string;
};

/** Deterministic clean SVG QR pattern fallback when offline or img.vietqr.io cannot be reached. */
function FallbackQrSvg({ seed }: { seed: string }) {
  const cells = useMemo(() => {
    const size = 21;
    const grid: boolean[] = [];
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const inFinder = (r: number, c: number) =>
      (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (inFinder(r, c)) {
          const lr = r >= size - 7 ? r - (size - 7) : r;
          const lc = c >= size - 7 ? c - (size - 7) : c;
          const border = lr === 0 || lr === 6 || lc === 0 || lc === 6;
          const center = lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4;
          grid.push(border || center);
        } else {
          hash = (Math.imul(hash ^ (r * 31 + c), 1103515245) + 12345) >>> 0;
          grid.push((hash & 3) > 1);
        }
      }
    }
    return grid;
  }, [seed]);

  return (
    <svg
      viewBox="0 0 21 21"
      width={184}
      height={184}
      aria-label="Mã QR thanh toán"
      style={{
        display: "block",
        background: "#ffffff",
        padding: 10,
        borderRadius: 12,
        border: "1px solid var(--color-border)",
      }}
    >
      {cells.map((filled, idx) =>
        filled ? (
          <rect
            key={idx}
            x={idx % 21}
            y={Math.floor(idx / 21)}
            width={1}
            height={1}
            fill="#111827"
          />
        ) : null,
      )}
    </svg>
  );
}

export function PaymentGatewayModal({
  open,
  session,
  onResolve,
  onClose,
}: {
  open: boolean;
  session: PaymentGatewaySession | null;
  onResolve: (outcome: "Success" | "Failed" | "Timeout") => Promise<void> | void;
  onClose: () => void;
}) {
  const [secondsLeft, setSecondsLeft] = useState(900);
  const [vnpayTab, setVnpayTab] = useState<"qr" | "atm">("qr");
  const [selectedBank, setSelectedBank] = useState("NCB");
  const [cardNumber, setCardNumber] = useState("9704198526191432198");
  const [cardHolder, setCardHolder] = useState("NGUYEN VAN A");
  const [cardDate, setCardDate] = useState("07/15");
  const [otpInput, setOtpInput] = useState("123456");
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copiedField, setCopiedField] = useState("");

  useEffect(() => {
    if (!open || !session) return;
    setSecondsLeft(900);
    setImgFailed(false);
    setImgLoaded(false);
    setSubmitting(false);
    setCopiedField("");
  }, [open, session?.orderCode, session?.gateway]);

  useEffect(() => {
    if (!open) return;
    const t = window.setInterval(() => {
      setSecondsLeft((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [open]);

  if (!open || !session) return null;

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  const vietQrImgUrl = `https://img.vietqr.io/image/VCB-1026742159-compact2.png?amount=${Math.round(
    session.amount,
  )}&addInfo=${encodeURIComponent(session.orderCode)}&accountName=NGUYEN%20TUAN%20DUY`;

  const copyText = (label: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedField(label);
    window.setTimeout(() => setCopiedField(""), 1500);
  };

  const handleAction = async (outcome: "Success" | "Failed" | "Timeout") => {
    setSubmitting(true);
    try {
      await onResolve(outcome);
    } finally {
      setSubmitting(false);
    }
  };

  const brandColor =
    session.gateway === "MOMO"
      ? "#a50064"
      : session.gateway === "VIETQR"
        ? "#0f766e"
        : "#005baa";

  const brandTitle =
    session.gateway === "MOMO"
      ? "Cổng Thanh Toán Ví MoMo"
      : session.gateway === "VIETQR"
        ? "Chuyển Khoản Nhanh VietQR 24/7"
        : "Cổng Thanh Toán VNPAY";

  return (
    <Modal open={open} onClose={submitting ? () => {} : onClose} contentClassName="review-dialog tc-pay-dialog">
      <div
        className="tc-pay-head"
        style={{
          background: brandColor,
          color: "#ffffff",
          margin: "-24px -24px 18px",
          padding: "18px 24px",
          borderRadius: "14px 14px 0 0",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
        }}
      >
        <div>
          <span style={{ fontSize: 12, opacity: 0.85, display: "block" }}>
            TeeCraft Sandbox Gateway · Mã đơn {session.orderCode}
          </span>
          <h2 style={{ margin: "2px 0 0", fontSize: 18, color: "#ffffff" }}>{brandTitle}</h2>
        </div>
        <div style={{ textAlign: "right" }}>
          <span style={{ fontSize: 11, opacity: 0.85, display: "block" }}>Hết hạn sau</span>
          <strong style={{ fontSize: 16, fontFamily: "var(--font-mono)" }}>
            {mins}:{secs}
          </strong>
        </div>
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "12px 14px",
          background: "var(--color-bg-subtle)",
          borderRadius: 10,
          border: "1px solid var(--color-border)",
          marginBottom: 16,
        }}
      >
        <div>
          <small style={{ color: "var(--color-text-secondary)", display: "block" }}>
            Số tiền thanh toán
          </small>
          <strong style={{ fontSize: 20, color: brandColor }}>{formatPrice(session.amount)}</strong>
        </div>
        <div style={{ textAlign: "right" }}>
          <small style={{ color: "var(--color-text-secondary)", display: "block" }}>
            Nội dung / Mã tham chiếu
          </small>
          <code style={{ fontWeight: 700, fontSize: 13 }}>{session.orderCode}</code>
        </div>
      </div>

      {session.gateway === "VNPAY" && (
        <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          <button
            type="button"
            className={vnpayTab === "qr" ? "add-main" : "outline"}
            style={{ flex: 1, height: 38, fontSize: 13 }}
            onClick={() => setVnpayTab("qr")}
          >
            Quét mã VNPAY-QR
          </button>
          <button
            type="button"
            className={vnpayTab === "atm" ? "add-main" : "outline"}
            style={{ flex: 1, height: 38, fontSize: 13 }}
            onClick={() => setVnpayTab("atm")}
          >
            Thẻ ATM / TK Ngân hàng
          </button>
        </div>
      )}

      {(session.gateway === "VIETQR" ||
        session.gateway === "MOMO" ||
        (session.gateway === "VNPAY" && vnpayTab === "qr")) && (
        <div className="tc-payment-qr-grid">
          <div style={{ justifySelf: "center" }}>
            {session.gateway === "VIETQR" && !imgFailed ? (
              <div style={{ position: "relative", width: 184, minHeight: 184 }}>
                {!imgLoaded && (
                  <FallbackQrSvg seed={session.qrPayload || `${session.gateway}|${session.orderCode}`} />
                )}
                <img
                  src={vietQrImgUrl}
                  alt={`VietQR ${session.orderCode}`}
                  onLoad={() => setImgLoaded(true)}
                  onError={() => setImgFailed(true)}
                  style={{
                    width: 184,
                    height: "auto",
                    borderRadius: 10,
                    border: "1px solid var(--color-border)",
                    display: imgLoaded ? "block" : "none",
                  }}
                />
              </div>
            ) : (
              <FallbackQrSvg seed={session.qrPayload || `${session.gateway}|${session.orderCode}`} />
            )}
          </div>

          <div style={{ fontSize: 13, lineHeight: 1.6 }}>
            {session.gateway === "VIETQR" ? (
              <>
                <p style={{ margin: "0 0 6px" }}>
                  Mở app ngân hàng bất kỳ hỗ trợ <b>VietQR / NAPAS 247</b> và quét mã bên trái hoặc chuyển khoản thủ công:
                </p>
                <div style={{ display: "grid", gap: 6, background: "#f8fafc", padding: 10, borderRadius: 8 }}>
                  <div>
                    Ngân hàng: <b>Vietcombank (VCB)</b>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span>
                      STK: <b>1026742159</b>
                    </span>
                    <button
                      type="button"
                      className="text-button"
                      style={{ fontSize: 12 }}
                      onClick={() => copyText("stk", "1026742159")}
                    >
                      {copiedField === "stk" ? "Đã chép" : "Sao chép"}
                    </button>
                  </div>
                  <div>
                    Chủ TK: <b>NGUYEN TUAN DUY</b>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span>
                      Nội dung: <b>{session.orderCode}</b>
                    </span>
                    <button
                      type="button"
                      className="text-button"
                      style={{ fontSize: 12 }}
                      onClick={() => copyText("memo", session.orderCode)}
                    >
                      {copiedField === "memo" ? "Đã chép" : "Sao chép"}
                    </button>
                  </div>
                </div>
              </>
            ) : session.gateway === "MOMO" ? (
              <>
                <p style={{ margin: "0 0 8px" }}>
                  Mở ứng dụng <b>Ví MoMo</b> trên điện thoại và quét mã QR để xác thực thanh toán tức thời.
                </p>
                <div style={{ background: "#fdf2f8", padding: 10, borderRadius: 8, color: "#831843" }}>
                  Đơn vị thụ hưởng: <b>TEECRAFT POD STUDIO</b>
                  <br />
                  Mã đối soát: <b>{session.orderCode}</b>
                </div>
              </>
            ) : (
              <>
                <p style={{ margin: "0 0 8px" }}>
                  Mở ứng dụng Mobile Banking hỗ trợ <b>VNPAY-QR</b> để quét mã thanh toán an toàn.
                </p>
                <div style={{ background: "#eff6ff", padding: 10, borderRadius: 8, color: "#1e3a8a" }}>
                  Hỗ trợ hơn 35 ngân hàng nội địa (Vietcombank, BIDV, Techcombank, MB, ACB, TPBank...).
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {session.gateway === "VNPAY" && vnpayTab === "atm" && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", gap: 6, marginBottom: 10, flexWrap: "wrap" }}>
            {["NCB", "Vietcombank", "BIDV", "Techcombank"].map((bank) => (
              <button
                key={bank}
                type="button"
                className={selectedBank === bank ? "add-main" : "outline"}
                style={{ height: 32, padding: "0 12px", fontSize: 12 }}
                onClick={() => setSelectedBank(bank)}
              >
                {bank}
              </button>
            ))}
          </div>
          <div className="form-grid">
            <label className="full">
              Số thẻ ATM Test ({selectedBank})
              <input value={cardNumber} onChange={(e) => setCardNumber(e.target.value)} />
            </label>
            <label>
              Tên chủ thẻ
              <input value={cardHolder} onChange={(e) => setCardHolder(e.target.value)} />
            </label>
            <label>
              Ngày phát hành
              <input value={cardDate} onChange={(e) => setCardDate(e.target.value)} />
            </label>
            <label className="full">
              Mã OTP Sandbox (VNPAY test: 123456)
              <input value={otpInput} onChange={(e) => setOtpInput(e.target.value)} />
            </label>
          </div>
        </div>
      )}

      <div
        className="tc-alert-banner info"
        style={{ marginBottom: 16, fontSize: 12, padding: "8px 12px" }}
      >
        <Icon name="lock" size={14} />
        <span>
          Môi trường Sandbox đồ án: Sau khi quét QR hoặc nhập thẻ test, bấm{" "}
          <b>Xác nhận thanh toán</b> để kích hoạt IPN ký HMAC-SHA256 &amp; tự động duyệt đơn.
        </span>
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button
          type="button"
          className="add-main"
          disabled={submitting}
          style={{ flex: 2, background: brandColor }}
          onClick={() => handleAction("Success")}
        >
          {submitting
            ? "Đang đối soát IPN..."
            : session.gateway === "VIETQR"
              ? "Tôi đã chuyển khoản · Xác nhận"
              : "Xác nhận thanh toán"}
        </button>
        <button
          type="button"
          className="outline"
          disabled={submitting}
          style={{ flex: 1 }}
          onClick={() => handleAction("Failed")}
        >
          Hủy giao dịch
        </button>
      </div>

      <div style={{ textAlign: "center", marginTop: 10 }}>
        <button
          type="button"
          className="text-button"
          disabled={submitting}
          style={{ fontSize: 12, color: "var(--color-text-secondary)" }}
          onClick={() => handleAction("Timeout")}
        >
          (Sandbox) Giả lập cổng thanh toán Timeout đối soát
        </button>
      </div>
    </Modal>
  );
}
