import type { StoreOrder } from "../../../domain/order";
import { formatPrice } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { cleanTimelineNote } from "../../../utils/display";

export function Invoice({
  order,
  onBack,
  onShop,
}: {
  order: StoreOrder | null;
  onBack: () => void;
  onShop: () => void;
}) {
  if (!order) {
    return (
      <main className="confirmation-page">
        <div className="confirmation-card" style={{ textAlign: "center", padding: 36 }}>
          <h2>Không tìm thấy hóa đơn</h2>
          <p style={{ color: "var(--color-text-secondary)", marginBottom: 18 }}>
            Vui lòng đăng nhập đúng tài khoản đã đặt đơn hoặc chọn đơn hàng từ mục Đơn Mua.
          </p>
          <button className="primary dark" onClick={onBack}>
            Quay lại Đơn của tôi
          </button>
        </div>
      </main>
    );
  }

  const subtotal = order.lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
  const shipping = order.shippingMethod.toLowerCase().includes("nhanh")
    ? 45000
    : subtotal >= 500000
      ? 0
      : 30000;
  const discount = Math.max(0, subtotal + shipping - order.total);

  return (
    <main className="confirmation-page tc-invoice-page">
      <style>{`
        @media print {
          header, footer, .tc-invoice-actions, .tf-hero-promo-badge { display: none !important; }
          main.tc-invoice-page { padding: 0 !important; margin: 0 !important; max-width: 100% !important; }
          .tc-invoice-sheet { border: none !important; box-shadow: none !important; }
        }
      `}</style>

      <div
        className="tc-invoice-actions"
        style={{
          maxWidth: 720,
          margin: "0 auto 16px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10,
        }}
      >
        <button
          type="button"
          className="outline"
          onClick={onBack}
          style={{
            margin: 0,
            height: 40,
            minHeight: 40,
            padding: "0 16px",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            whiteSpace: "nowrap",
            lineHeight: 1,
          }}
        >
          ← Quay lại
        </button>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button
            type="button"
            className="outline"
            onClick={onShop}
            style={{
              margin: 0,
              height: 40,
              minHeight: 40,
              padding: "0 16px",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              whiteSpace: "nowrap",
              lineHeight: 1,
            }}
          >
            Tiếp tục mua sắm
          </button>
          <button
            type="button"
            className="primary dark"
            onClick={() => window.print()}
            style={{
              margin: 0,
              height: 40,
              minHeight: 40,
              padding: "0 16px",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              whiteSpace: "nowrap",
              lineHeight: 1,
            }}
          >
            <Icon name="upload" size={15} /> In / Lưu PDF hóa đơn
          </button>
        </div>
      </div>

      <article
        className="confirmation-card tc-invoice-sheet"
        style={{ padding: 28, background: "#fff" }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr) auto",
            alignItems: "start",
            borderBottom: "2px solid var(--color-border)",
            paddingBottom: 18,
            marginBottom: 18,
            gap: 16,
          }}
        >
          <div>
            <div className="logo" style={{ marginBottom: 6 }}>
              TEE<span>CRAFT</span>
              <b>.</b>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: "var(--color-text-secondary)" }}>
              CÔNG TY TNHH NỀN TẢNG POD TEECRAFT VIỆT NAM
            </p>
            <p style={{ margin: 0, fontSize: 12, color: "var(--color-text-secondary)" }}>
              125 Nguyễn Trãi, Quận 1, TP. Hồ Chí Minh - Hotline: 1900 6868 - hotro@teecraft.vn
            </p>
          </div>
          <div style={{ textAlign: "right" }}>
            <small style={{ color: "var(--color-text-secondary)", fontWeight: 700 }}>
              BIÊN LAI / HÓA ĐƠN ĐIỆN TỬ
            </small>
            <h1 style={{ fontSize: 22, margin: "4px 0" }}>{order.id}</h1>
            <span style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>
              Ngày lập: {order.date}
            </span>
          </div>
        </div>

        <div className="confirmation-delivery" style={{ marginBottom: 20 }}>
          <span>
            <small>KHÁCH HÀNG &amp; ĐỊA CHỈ NHẬN</small>
            <b>{order.customer}</b>
            <i>
              {order.phone} - {order.email}
            </i>
            <i>{order.address}</i>
          </span>
          <span>
            <small>THANH TOÁN &amp; VẬN CHUYỂN</small>
            <b>
              {order.paymentMethod} - {order.payment}
            </b>
            <i>Hình thức giao: {order.shippingMethod}</i>
            <i>Trạng thái đơn: {cleanTimelineNote(order.status)}</i>
            {order.trackingCode && <i>Mã vận đơn: {order.trackingCode}</i>}
          </span>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: 13,
              marginBottom: 18,
            }}
          >
            <thead>
              <tr style={{ borderBottom: "2px solid var(--color-border)", textAlign: "left" }}>
                <th style={{ padding: "10px 8px" }}>Sản phẩm &amp; Tùy biến phôi in</th>
                <th style={{ padding: "10px 8px", textAlign: "center" }}>SL</th>
                <th style={{ padding: "10px 8px", textAlign: "right" }}>Đơn giá</th>
                <th style={{ padding: "10px 8px", textAlign: "right" }}>Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              {order.lines.map((line, i) => (
                <tr
                  key={`${line.productId}-${line.color}-${line.size}-${i}`}
                  style={{ borderBottom: "1px solid var(--color-border)" }}
                >
                  <td style={{ padding: "12px 8px" }}>
                    <b>{line.name}</b>
                    <div style={{ color: "var(--color-text-secondary)", fontSize: 12 }}>
                      Màu: {line.color} - Size: {line.size} - {line.printSide || "Mặt trước"}
                      {line.blankStyle ? `, ${line.blankStyle}` : ""}
                    </div>
                  </td>
                  <td style={{ padding: "12px 8px", textAlign: "center" }}>{line.quantity}</td>
                  <td style={{ padding: "12px 8px", textAlign: "right" }}>
                    {formatPrice(line.unitPrice)}
                  </td>
                  <td style={{ padding: "12px 8px", textAlign: "right", fontWeight: 700 }}>
                    {formatPrice(line.unitPrice * line.quantity)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div style={{ display: "grid", gap: 6, maxWidth: 340, marginLeft: "auto", fontSize: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span>Tạm tính</span>
            <b>{formatPrice(subtotal)}</b>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span>Phí vận chuyển</span>
            <b>{shipping === 0 ? "Miễn phí" : formatPrice(shipping)}</b>
          </div>
          {discount > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", color: "var(--color-success)" }}>
              <span>Ưu đãi giảm giá</span>
              <b>−{formatPrice(discount)}</b>
            </div>
          )}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              paddingTop: 10,
              borderTop: "2px solid var(--color-border)",
              fontSize: 17,
            }}
          >
            <b>Tổng cộng</b>
            <b style={{ color: "var(--brand-primary-ink)" }}>{formatPrice(order.total)}</b>
          </div>
        </div>

        <p
          style={{
            marginTop: 24,
            paddingTop: 14,
            borderTop: "1px dashed var(--color-border)",
            fontSize: 12,
            color: "var(--color-text-secondary)",
          }}
        >
          {order.policyAcceptedAt
            ? `Khách hàng đã xác nhận Chính sách bảo hành POD 7 ngày lúc ${order.policyAcceptedAt}. `
            : ""}
          Bảo hành in lại hoặc hoàn tiền 100% trong vòng 7 ngày kể từ khi nhận hàng đối với lỗi in
          ấn, sai mẫu hoặc hư hỏng vận chuyển.
        </p>
      </article>
    </main>
  );
}
