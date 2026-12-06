import { useState } from "react";
import type { CustomerSession } from "../../../app/app.types";
import type {
  CartSelectionItem,
  CheckoutOrderInput,
  PaymentGatewayMethod,
  StoreOrderLine,
} from "../../../domain/order";
import { formatPrice, products } from "../../../data/products.mock";
import { OrderSummary } from "../../../components/commerce/OrderSummary";
import { Icon } from "../../../components/ui/Icon";

export function Checkout({
  items,
  customerSession,
  onPlaceOrder,
}: {
  items: CartSelectionItem[];
  customerSession: CustomerSession;
  onPlaceOrder: (order: CheckoutOrderInput) => void;
}) {
  const defaultAddr =
    customerSession.addresses.find((a) => a.isDefault) || customerSession.addresses[0];

  const [selectedAddressId, setSelectedAddressId] = useState(defaultAddr?.id || "custom");
  const [customer, setCustomer] = useState(defaultAddr?.recipient || customerSession.name);
  const [phone, setPhone] = useState(defaultAddr?.phone || customerSession.phone);
  const [email, setEmail] = useState(customerSession.email);
  const [address, setAddress] = useState(defaultAddr?.street || "128 Nguyễn Trãi, Phường 3");
  const [city, setCity] = useState(defaultAddr?.city || "TP. Hồ Chí Minh");
  const [district, setDistrict] = useState(defaultAddr?.district || "Quận 5");
  const [shippingMethod, setShippingMethod] = useState("Giao hàng tiêu chuẩn");
  const [paymentMethod, setPaymentMethod] = useState<PaymentGatewayMethod>("VNPay");
  const [policyAccepted, setPolicyAccepted] = useState(false);
  const [formError, setFormError] = useState("");

  const orderLines: StoreOrderLine[] = items
    .filter((entry) => entry.isAvailable && !entry.isTakenDown)
    .map((entry) => {
      const product = products.find((p) => p.id === entry.productId) || products[0];
      return {
        productId: product.id,
        name: product.name,
        image: product.image,
        color: entry.color,
        size: entry.size,
        printSide: entry.printSide,
        blankStyle: entry.blankStyle,
        quantity: entry.quantity,
        unitPrice: product.price,
      };
    });

  const subtotal = orderLines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const shipping =
    shippingMethod === "Giao hàng nhanh" ? 45000 : subtotal >= 499000 || subtotal === 0 ? 0 : 30000;

  const selectSavedAddress = (addrId: string) => {
    setSelectedAddressId(addrId);
    const found = customerSession.addresses.find((a) => a.id === addrId);
    if (found) {
      setCustomer(found.recipient);
      setPhone(found.phone);
      setAddress(found.street);
      setDistrict(found.district);
      setCity(found.city);
    }
  };

  const submitOrder = () => {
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
    if (!policyAccepted) {
      setFormError("Vui lòng xác nhận Chính sách đổi trả POD 7 ngày trước khi thanh toán.");
      return;
    }
    setFormError("");
    onPlaceOrder({
      customer: customer.trim(),
      phone: phone.trim(),
      email: email.trim(),
      address: `${address.trim()}, ${district}, ${city}`,
      total: subtotal + shipping,
      payment: "Chờ thanh toán",
      paymentMethod,
      shippingMethod,
      policyAcceptedAt: new Date().toLocaleString("vi-VN"),
      initialPaymentOutcome: "Success",
      lines: orderLines,
    });
  };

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
                  {addr.street}, {addr.district}, {addr.city}
                </small>
              </button>
            ))}
          </div>

          <div className="form-grid">
            <label>
              Họ và tên
              <input value={customer} onChange={(event) => setCustomer(event.target.value)} />
            </label>
            <label>
              Số điện thoại
              <input value={phone} onChange={(event) => setPhone(event.target.value)} />
            </label>
            <label className="full">
              Email nhận hóa đơn & OTP tra cứu
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label className="full">
              Địa chỉ chi tiết
              <input value={address} onChange={(event) => setAddress(event.target.value)} />
            </label>
            <label>
              Tỉnh / Thành phố
              <select value={city} onChange={(event) => setCity(event.target.value)}>
                <option>TP. Hồ Chí Minh</option>
                <option>Hà Nội</option>
                <option>Đà Nẵng</option>
              </select>
            </label>
            <label>
              Quận / Huyện
              <select value={district} onChange={(event) => setDistrict(event.target.value)}>
                <option>Quận 5</option>
                <option>Quận 1</option>
                <option>Quận 3</option>
                <option>Quận Bình Thạnh</option>
              </select>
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
                Nhận hàng trong 3–5 ngày · {subtotal >= 499000 ? "Miễn phí" : "30.000 ₫"}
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
              <small>Nhận hàng trong 1–2 ngày · 45.000 ₫</small>
            </label>
          </div>

          <h2>03. Phương thức thanh toán</h2>
          <div className="payment">
            {(
              [
                ["VNPay", "Thẻ nội địa ATM / Tài khoản ngân hàng / VNPAY-QR"],
                ["MoMo", "Ví điện tử MoMo xác thực nhanh qua OTP/QR"],
                ["VietQR", "Chuyển khoản nhanh 24/7 tự động đối soát mã đơn"],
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
          <div className="total">
            <span>Tổng thanh toán</span>
            <b>{formatPrice(subtotal + shipping)}</b>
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
            disabled={!policyAccepted || orderLines.length === 0}
            onClick={submitOrder}
          >
            <Icon name="lock" size={16} /> Thanh toán qua {paymentMethod}
          </button>
          <small>
            {!policyAccepted
              ? "Vui lòng tích đồng ý Chính sách đổi trả POD 7 ngày để mở khóa thanh toán."
              : "Giao dịch được bảo mật và đối soát tức thời."}
          </small>
        </OrderSummary>
      </div>
    </main>
  );
}
