import { useEffect, useState } from "react";
import type { CustomerSession } from "../../../app/app.types";
import type { DesignItem } from "../../../domain/design";
import type {
  CartSelectionItem,
  CheckoutOrderInput,
  PaymentGatewayMethod,
  StoreOrderLine,
} from "../../../domain/order";
import { VIETNAM_PROVINCES, getDistrictSuggestions } from "../../../data/vietnamLocations";
import { formatPrice, products as baseProducts, type Product } from "../../../data/products.mock";
import { isProductTakenDownByDesign } from "../../../services/catalog.service";
import { evaluateCoupon } from "../../../services/coupon.service";
import { Icon } from "../../../components/ui/Icon";

export function Checkout({
  items,
  customerSession,
  catalogProducts = [],
  designItems = [],
  appliedCoupon = "",
  onApplyCoupon,
  onPlaceOrder,
  onGoCart,
  onGoProducts,
}: {
  items: CartSelectionItem[];
  customerSession: CustomerSession;
  catalogProducts?: Product[];
  designItems?: DesignItem[];
  appliedCoupon?: string;
  onApplyCoupon?: (code: string) => void;
  onPlaceOrder: (order: CheckoutOrderInput) => Promise<void> | void;
  onGoCart?: () => void;
  onGoProducts?: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [couponDraft, setCouponDraft] = useState(appliedCoupon);
  const [couponMsg, setCouponMsg] = useState("");
  const defaultAddr =
    customerSession.addresses.find((a) => a.isDefault) || customerSession.addresses[0];

  const [selectedAddressId, setSelectedAddressId] = useState(defaultAddr?.id || "custom");
  const [customer, setCustomer] = useState(defaultAddr?.recipient || customerSession.name);
  const [phone, setPhone] = useState(defaultAddr?.phone || customerSession.phone);
  const [email, setEmail] = useState(customerSession.email);
  const [address, setAddress] = useState(defaultAddr?.street || "");
  const [ward, setWard] = useState(defaultAddr?.ward || "");
  const [city, setCity] = useState(defaultAddr?.city || "TP. Hồ Chí Minh");
  const [district, setDistrict] = useState(defaultAddr?.district || "Quận 5");
  const [shippingMethod, setShippingMethod] = useState("Giao hàng tiêu chuẩn");
  const [paymentMethod, setPaymentMethod] = useState<PaymentGatewayMethod>("VNPay");
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    const def =
      customerSession.addresses.find((a) => a.isDefault) || customerSession.addresses[0];
    if (def && !address) {
      setSelectedAddressId(def.id);
      setCustomer(def.recipient);
      setPhone(def.phone);
      setAddress(def.street);
      setWard(def.ward || "");
      setDistrict(def.district);
      setCity(def.city);
    } else if (!customer && customerSession.name) {
      setCustomer(customerSession.name);
    }
    if (!email && customerSession.email) setEmail(customerSession.email);
    if (!phone && customerSession.phone) setPhone(customerSession.phone);
  }, [customerSession]);

  const orderLines: StoreOrderLine[] = items
    .filter(
      (entry) =>
        entry.isAvailable &&
        !entry.isTakenDown &&
        !isProductTakenDownByDesign(entry.productId, designItems),
    )
    .map((entry) => {
      const product: Product =
        (entry.apiProductId
          ? catalogProducts.find((p) => p.apiProductId === entry.apiProductId)
          : undefined) ||
        catalogProducts.find((p) => p.id === entry.productId) || {
          id: entry.productId,
          apiProductId: entry.apiProductId,
          name: entry.productName || entry.blankStyle || `Sản phẩm #${entry.productId}`,
          category: "Áo thun POD",
          price: entry.unitPrice ?? 299000,
          designer: "TeeCraft",
          image: entry.productImage || "",
          rating: "4.9",
          sold: 0,
          swatches: [entry.colorHex || "#22252A"],
          tag: "",
        };
      return {
        productId: product.id,
        name: product.name,
        image: product.image,
        color: entry.color,
        size: entry.size,
        printSide: entry.printSide,
        blankStyle: entry.blankStyle,
        garmentKey: entry.garmentKey,
        fabricKey: entry.fabricKey,
        genderFit: entry.genderFit,
        quantity: entry.quantity,
        unitPrice: entry.unitPrice ?? product.price,
      };
    });

  const subtotal = orderLines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const standardBaseFee = (() => {
    const raw = (city || "").toLowerCase();
    if (raw.includes("hồ chí minh") || raw.includes("ho chi minh") || raw === "tp.hcm" || raw === "hcm") {
      return 30000;
    }
    if (
      raw.includes("hà nội") ||
      raw.includes("ha noi") ||
      raw.includes("đà nẵng") ||
      raw.includes("da nang") ||
      raw.includes("bình dương") ||
      raw.includes("đồng nai") ||
      raw.includes("cần thơ")
    ) {
      return 35000;
    }
    return 40000;
  })();
  const expressShippingFee = standardBaseFee + 15000;
  const shipping =
    subtotal === 0
      ? 0
      : shippingMethod === "Giao hàng nhanh"
        ? expressShippingFee
        : subtotal >= 499000
          ? 0
          : standardBaseFee;
  const promo = evaluateCoupon(appliedCoupon, subtotal, shipping);
  const finalTotal = Math.max(subtotal > 0 ? 1000 : 0, subtotal + shipping - promo.discountAmount);

  const selectSavedAddress = (addrId: string) => {
    setSelectedAddressId(addrId);
    const found = customerSession.addresses.find((a) => a.id === addrId);
    if (found) {
      setCustomer(found.recipient);
      setPhone(found.phone);
      setAddress(found.street);
      setWard(found.ward || "");
      setDistrict(found.district);
      setCity(found.city);
    }
  };

  const submitOrder = async () => {
    if (submitting) return;
    if (!customer.trim() || !phone.trim() || !email.trim() || !address.trim()) {
      setFormError("Vui lòng nhập đầy đủ thông tin nhận hàng.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFormError("Địa chỉ email chưa đúng định dạng.");
      return;
    }
    if (phone.replace(/\D/g, "").length < 9) {
      setFormError("Số điện thoại nhận hàng chưa hợp lệ.");
      return;
    }
    if (district.trim().length < 2) {
      setFormError("Vui lòng nhập hoặc chọn Quận / Huyện.");
      return;
    }
    if (!policyAccepted) {
      setFormError("Vui lòng xác nhận Chính sách đổi trả trong 7 ngày trước khi thanh toán.");
      return;
    }
    setFormError("");
    setSubmitting(true);
    try {
      const formattedAddress = [address.trim(), ward.trim(), district.trim(), city]
        .filter(Boolean)
        .join(", ");
      await onPlaceOrder({
        customer: customer.trim(),
        phone: phone.trim(),
        email: email.trim(),
        address: formattedAddress,
        selectedAddressId: selectedAddressId !== "custom" ? selectedAddressId : undefined,
        total: finalTotal,
        payment: "Chờ thanh toán",
        paymentMethod,
        shippingMethod,
        policyAcceptedAt: new Date().toLocaleString("vi-VN"),
        initialPaymentOutcome: "Pending",
        couponCode: promo.valid ? promo.code : undefined,
        lines: orderLines,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Không thể tạo đơn hàng. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  };

  const districtSuggestions = getDistrictSuggestions(city);
  const totalQty = orderLines.reduce((s, l) => s + l.quantity, 0);

  const handleApplyInlineCoupon = () => {
    const res = evaluateCoupon(couponDraft, subtotal, shipping);
    if (!res.valid) {
      setCouponMsg(res.error || "Mã giảm giá chưa hợp lệ.");
      return;
    }
    setCouponMsg(`Đã áp dụng mã ${res.code}`);
    onApplyCoupon?.(res.code);
  };

  if (items.length === 0) {
    return (
      <main className="tf-checkout-page">
        <div className="empty-state" style={{ maxWidth: 560, margin: "40px auto", padding: 36, background: "#fff", borderRadius: 12, border: "1px solid #e5e7eb" }}>
          <Icon name="bag" size={40} />
          <h2 style={{ margin: "12px 0 8px" }}>Giỏ hàng của bạn đang trống</h2>
          <p style={{ color: "var(--color-text-secondary)", marginBottom: 20 }}>
            Hãy chọn ít nhất một mẫu áo thiết kế trước khi chuyển sang bước thanh toán.
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
            <button type="button" className="outline" onClick={onGoCart}>
              Xem giỏ hàng
            </button>
            <button type="button" className="primary" style={{ margin: 0 }} onClick={onGoProducts}>
              Khám phá sản phẩm
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="tf-checkout-page">
      <div className="tf-checkout-layout">
        <div className="tf-checkout-main">
          <div className="page-kicker">Thanh toán đơn hàng</div>
          <h1>Thông tin giao hàng &amp; Thanh toán</h1>

          <section className="tf-checkout-section">
            <h2>1. Thông tin liên hệ</h2>
            <div className="form-grid">
              <label>
                Email nhận hóa đơn &amp; mã tra cứu
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <label>
                Số điện thoại người nhận
                <input
                  value={phone}
                  onChange={(event) => {
                    setPhone(event.target.value);
                    setSelectedAddressId("custom");
                  }}
                />
              </label>
            </div>
          </section>

          <section className="tf-checkout-section">
            <h2>2. Địa chỉ nhận hàng</h2>
            {customerSession.addresses.length > 0 && (
              <div className="tc-address-pills" style={{ marginBottom: 14 }}>
                {customerSession.addresses.map((addr) => (
                  <button
                    key={addr.id}
                    type="button"
                    className={selectedAddressId === addr.id ? "active" : ""}
                    onClick={() => selectSavedAddress(addr.id)}
                  >
                    <b>{addr.recipient}</b>
                    <small>
                      {[addr.street, addr.ward, addr.district, addr.city].filter(Boolean).join(", ")}
                    </small>
                  </button>
                ))}
              </div>
            )}

            <div className="form-grid">
              <label className="full">
                Họ và tên người nhận
                <input
                  value={customer}
                  onChange={(event) => {
                    setCustomer(event.target.value);
                    setSelectedAddressId("custom");
                  }}
                />
              </label>
              <label>
                Tỉnh / Thành phố
                <select
                  value={city}
                  onChange={(event) => {
                    const nextProv = event.target.value;
                    setCity(nextProv);
                    setDistrict(getDistrictSuggestions(nextProv)[0] || "");
                    setSelectedAddressId("custom");
                  }}
                >
                  {VIETNAM_PROVINCES.map((prov) => (
                    <option key={prov} value={prov}>
                      {prov}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Quận / Huyện / Thị xã
                <input
                  list="tc-checkout-districts"
                  value={district}
                  placeholder="Chọn hoặc nhập Quận / Huyện"
                  onChange={(event) => {
                    setDistrict(event.target.value);
                    setSelectedAddressId("custom");
                  }}
                />
                <datalist id="tc-checkout-districts">
                  {districtSuggestions.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </label>
              <label>
                Phường / Xã
                <input
                  value={ward}
                  placeholder="Phường Bến Nghé"
                  onChange={(event) => {
                    setWard(event.target.value);
                    setSelectedAddressId("custom");
                  }}
                />
              </label>
              <label>
                Số nhà, tên đường
                <input
                  value={address}
                  placeholder="45 Lê Lợi"
                  onChange={(event) => {
                    setAddress(event.target.value);
                    setSelectedAddressId("custom");
                  }}
                />
              </label>
            </div>
          </section>

          <section className="tf-checkout-section">
            <h2>3. Phương thức vận chuyển</h2>
            <div className="tf-radio-group">
              <label className={shippingMethod === "Giao hàng tiêu chuẩn" ? "active" : ""}>
                <div className="tf-radio-left">
                  <input
                    type="radio"
                    name="shipping"
                    checked={shippingMethod === "Giao hàng tiêu chuẩn"}
                    onChange={() => setShippingMethod("Giao hàng tiêu chuẩn")}
                  />
                  <div>
                    <b>Giao hàng tiêu chuẩn (3–5 ngày)</b>
                    <small>Miễn phí vận chuyển cho đơn từ 499.000 ₫</small>
                  </div>
                </div>
                <strong>{subtotal >= 499000 ? "Miễn phí" : formatPrice(standardBaseFee)}</strong>
              </label>
              <label className={shippingMethod === "Giao hàng nhanh" ? "active" : ""}>
                <div className="tf-radio-left">
                  <input
                    type="radio"
                    name="shipping"
                    checked={shippingMethod === "Giao hàng nhanh"}
                    onChange={() => setShippingMethod("Giao hàng nhanh")}
                  />
                  <div>
                    <b>Giao hàng nhanh (1–2 ngày)</b>
                    <small>Ưu tiên xử lý in và bàn giao hỏa tốc</small>
                  </div>
                </div>
                <strong>{formatPrice(expressShippingFee)}</strong>
              </label>
            </div>
          </section>

          <section className="tf-checkout-section">
            <h2>4. Phương thức thanh toán</h2>
            <div className="tf-radio-group">
              {(
                [
                  ["VNPay", "Thẻ nội địa ATM / Tài khoản ngân hàng / VNPAY-QR"],
                  ["MoMo", "Ví điện tử MoMo xác thực nhanh qua OTP/QR"],
                  ["VietQR", "Chuyển khoản nhanh 24/7 tự động đối soát mã đơn"],
                  ["COD", "Thanh toán tiền mặt khi nhận hàng (không cần trả trước)"],
                ] as const
              ).map(([method, desc]) => (
                <label key={method} className={paymentMethod === method ? "active" : ""}>
                  <div className="tf-radio-left">
                    <input
                      type="radio"
                      name="pay"
                      checked={paymentMethod === method}
                      onChange={() => setPaymentMethod(method)}
                    />
                    <div>
                      <b>{method === "COD" ? "COD — Thanh toán khi nhận hàng" : method}</b>
                      {paymentMethod === method && <small>{desc}</small>}
                    </div>
                  </div>
                </label>
              ))}
            </div>
          </section>

          <label className="tc-policy-checkbox" style={{ marginTop: 18 }}>
            <input
              type="checkbox"
              checked={policyAccepted}
              onChange={(e) => setPolicyAccepted(e.target.checked)}
            />
            <span>
              Tôi đã đọc và đồng ý với <b>Chính sách đổi trả trong 7 ngày</b> (miễn phí lỗi in/vận
              chuyển, hỗ trợ đổi size 1 lần trong 7 ngày cho mẫu có sẵn, không hỗ trợ hoàn tiền vì
              đổi ý).
            </span>
          </label>

          {formError && <div className="checkout-error">{formError}</div>}

          <button
            className="add-main tf-checkout-submit"
            disabled={!policyAccepted || orderLines.length === 0 || submitting}
            onClick={submitOrder}
          >
            <Icon name="lock" size={16} />{" "}
            {submitting
              ? paymentMethod === "COD"
                ? "Đang xác nhận đặt hàng COD..."
                : `Đang mở cổng ${paymentMethod}...`
              : paymentMethod === "COD"
                ? `Đặt hàng COD - ${formatPrice(finalTotal)}`
                : `Thanh toán qua ${paymentMethod} - ${formatPrice(finalTotal)}`}
          </button>
          <small style={{ display: "block", marginTop: 8, color: "var(--color-text-secondary)" }}>
            {!policyAccepted
              ? "Vui lòng tích đồng ý Chính sách đổi trả trong 7 ngày để tiếp tục thanh toán."
              : paymentMethod === "COD"
                ? "Đơn COD tự động duyệt in ngay sau khi đặt, thanh toán tiền mặt cho shipper khi nhận hàng."
                : "Giao dịch được bảo mật và đối soát tức thời."}
          </small>
        </div>

        <aside className="tf-summary-panel">
            <h2>Đơn hàng của bạn ({totalQty})</h2>
            <div className="tf-summary-items">
              {orderLines.map((line) => (
                <div className="tf-summary-line" key={`${line.productId}-${line.color}-${line.size}`}>
                  <div className="tf-thumb-badge">
                    <img src={line.image} alt={line.name} />
                    <i>{line.quantity}</i>
                  </div>
                  <div className="tf-summary-line-meta">
                    <b>{line.name}</b>
                    <small>
                      {line.blankStyle || "Áo thun Cổ tròn"} - {line.color} - Size {line.size}
                    </small>
                  </div>
                  <strong>{formatPrice(line.unitPrice * line.quantity)}</strong>
                </div>
              ))}
            </div>

            <div className="tf-coupon-inline">
              <input
                value={couponDraft}
                onChange={(e) => setCouponDraft(e.target.value)}
                placeholder="Mã giảm giá (VD: TEECRAFT15)"
              />
              <button
                type="button"
                disabled={!couponDraft.trim()}
                onClick={handleApplyInlineCoupon}
              >
                Áp dụng
              </button>
            </div>
            {couponMsg && !promo.valid && (
              <small
                style={{
                  display: "block",
                  marginBottom: 10,
                  color: "var(--color-danger)",
                  fontWeight: 600,
                }}
              >
                {couponMsg}
              </small>
            )}
            {promo.valid && (
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, fontSize: 13 }}>
                <span style={{ color: "var(--color-success)", fontWeight: 600 }}>
                  Đang áp dụng mã: {promo.code}
                </span>
                <button
                  type="button"
                  className="outline"
                  style={{ padding: "3px 10px", fontSize: 12, minHeight: 28 }}
                  onClick={() => {
                    setCouponDraft("");
                    setCouponMsg("");
                    onApplyCoupon?.("");
                  }}
                >
                  Gỡ mã
                </button>
              </div>
            )}

            <div className="tf-summary-rows">
              <div>
                <span>Tạm tính ({totalQty} sản phẩm)</span>
                <b>{formatPrice(subtotal)}</b>
              </div>
              <div>
                <span>
                  Vận chuyển ({shippingMethod === "Giao hàng nhanh" ? "Nhanh" : "Tiêu chuẩn"})
                </span>
                <b>{shipping === 0 ? "Miễn phí" : formatPrice(shipping)}</b>
              </div>
              {promo.valid && promo.discountAmount > 0 && (
                <div style={{ color: "var(--color-success)" }}>
                  <span>Giảm giá ({promo.code})</span>
                  <b>−{formatPrice(promo.discountAmount)}</b>
                </div>
              )}
            </div>

            <div className="tf-summary-total">
              <span>Tổng cộng</span>
              <strong>{formatPrice(finalTotal)}</strong>
            </div>
        </aside>
      </div>
    </main>
  );
}
