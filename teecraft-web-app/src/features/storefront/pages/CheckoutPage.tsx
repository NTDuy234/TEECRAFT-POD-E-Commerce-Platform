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
import { OrderSummary } from "../../../components/commerce/OrderSummary";
import { Icon } from "../../../components/ui/Icon";

export function Checkout({
  items,
  customerSession,
  catalogProducts = baseProducts,
  designItems = [],
  appliedCoupon = "",
  onPlaceOrder,
}: {
  items: CartSelectionItem[];
  customerSession: CustomerSession;
  catalogProducts?: Product[];
  designItems?: DesignItem[];
  appliedCoupon?: string;
  onPlaceOrder: (order: CheckoutOrderInput) => Promise<void> | void;
}) {
  const [submitting, setSubmitting] = useState(false);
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
      const product =
        catalogProducts.find((p) => p.id === entry.productId) ||
        baseProducts.find((p) => p.id === entry.productId) ||
        baseProducts[0];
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
      setFormError("Vui lòng xác nhận Chính sách đổi trả POD 7 ngày trước khi thanh toán.");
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

  return (
    <main className="checkout-page">
      <div className="page-kicker">Thanh toán trực tuyến an toàn</div>
      <h1>Hoàn tất đơn hàng</h1>
      <div className="checkout-grid">
        <div className="checkout-form">
          <h2>01. Chọn địa chỉ nhận hàng</h2>
          <div className="tc-address-pills">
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

          <div className="form-grid">
            <label>
              Họ và tên
              <input
                value={customer}
                onChange={(event) => {
                  setCustomer(event.target.value);
                  setSelectedAddressId("custom");
                }}
              />
            </label>
            <label>
              Số điện thoại
              <input
                value={phone}
                onChange={(event) => {
                  setPhone(event.target.value);
                  setSelectedAddressId("custom");
                }}
              />
            </label>
            <label className="full">
              Email nhận hóa đơn & OTP tra cứu
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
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
              Tỉnh / Thành phố (63 tỉnh/thành)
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
          </div>

          <h2>02. Phương thức vận chuyển</h2>
          <div className="payment">
            <label>
              <input
                type="radio"
                name="shipping"
                checked={shippingMethod === "Giao hàng tiêu chuẩn"}
                onChange={() => setShippingMethod("Giao hàng tiêu chuẩn")}
              />{" "}
              Giao hàng tiêu chuẩn
              <small>
                Nhận hàng trong 3–5 ngày · {subtotal >= 499000 ? "Miễn phí" : formatPrice(standardBaseFee)}
              </small>
            </label>
            <label>
              <input
                type="radio"
                name="shipping"
                checked={shippingMethod === "Giao hàng nhanh"}
                onChange={() => setShippingMethod("Giao hàng nhanh")}
              />{" "}
              Giao hàng nhanh
              <small>Nhận hàng trong 1–2 ngày · {formatPrice(expressShippingFee)}</small>
            </label>
          </div>

          <h2>03. Phương thức thanh toán</h2>
          <div className="payment">
            {(
              [
                ["VNPay", "Thẻ nội địa ATM / Tài khoản ngân hàng / VNPAY-QR"],
                ["MoMo", "Ví điện tử MoMo xác thực nhanh qua OTP/QR"],
                ["VietQR", "Chuyển khoản nhanh 24/7 tự động đối soát mã đơn"],
                ["COD", "Thanh toán tiền mặt khi nhận hàng (không cần trả trước)"],
              ] as const
            ).map(([method, desc]) => (
              <label key={method}>
                <input
                  type="radio"
                  name="pay"
                  checked={paymentMethod === method}
                  onChange={() => setPaymentMethod(method)}
                />{" "}
                {method}
                <small>{desc}</small>
              </label>
            ))}
          </div>
        </div>

        <OrderSummary>
          <h2>Đơn hàng ({orderLines.reduce((s, l) => s + l.quantity, 0)})</h2>
          {orderLines.map((line) => (
            <div className="mini-item" key={`${line.productId}-${line.color}-${line.size}`}>
              <img src={line.image} alt={line.name} />
              <span>
                {line.name}
                <small>
                  {line.color} / {line.size} · {line.printSide} · SL {line.quantity}
                </small>
              </span>
              <b>{formatPrice(line.unitPrice * line.quantity)}</b>
            </div>
          ))}
          {promo.valid && promo.discountAmount > 0 && (
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 13,
                margin: "10px 0",
                color: "var(--color-success)",
              }}
            >
              <span>Mã giảm giá ({promo.code})</span>
              <b>−{formatPrice(promo.discountAmount)}</b>
            </div>
          )}
          <div className="total">
            <span>Tổng thanh toán</span>
            <b>{formatPrice(finalTotal)}</b>
          </div>

          <label className="tc-policy-checkbox">
            <input
              type="checkbox"
              checked={policyAccepted}
              onChange={(e) => setPolicyAccepted(e.target.checked)}
            />
            <span>
              Tôi đã đọc và đồng ý với <b>Chính sách đổi trả hàng in theo yêu cầu (POD) 7 ngày</b>{" "}
              (chỉ hỗ trợ lỗi in/vận chuyển, không hỗ trợ đổi ý hoặc chọn nhầm size).
            </span>
          </label>

          {formError && <div className="checkout-error">{formError}</div>}
          <button
            className="add-main"
            disabled={!policyAccepted || orderLines.length === 0 || submitting}
            onClick={submitOrder}
          >
            <Icon name="lock" size={16} />{" "}
            {submitting
              ? paymentMethod === "COD"
                ? "Đang xác nhận đặt hàng COD..."
                : `Đang khởi tạo cổng ${paymentMethod}...`
              : paymentMethod === "COD"
                ? "Đặt hàng COD (Trả tiền khi nhận)"
                : `Thanh toán qua ${paymentMethod}`}
          </button>
          <small>
            {!policyAccepted
              ? "Vui lòng tích đồng ý Chính sách đổi trả POD 7 ngày để mở khóa thanh toán."
              : paymentMethod === "COD"
                ? "Đơn COD tự động duyệt in ngay sau khi đặt, thanh toán tiền mặt cho shipper khi nhận hàng."
                : "Giao dịch được bảo mật và đối soát tức thời."}
          </small>
        </OrderSummary>
      </div>
    </main>
  );
}
