export type PolicySlug = "privacy" | "terms" | "shipping" | "sizing";

const SIZE_CHART_ROWS = [
  { size: "S", weight: "Dưới 55 kg", length: "66 cm", chest: "48 cm" },
  { size: "M", weight: "55 – 65 kg", length: "69 cm", chest: "51 cm" },
  { size: "L", weight: "66 – 75 kg", length: "72 cm", chest: "54 cm" },
  { size: "XL", weight: "76 – 85 kg", length: "75 cm", chest: "57 cm" },
  { size: "2XL", weight: "86 – 95 kg", length: "77 cm", chest: "60 cm" },
  { size: "3XL", weight: "Trên 95 kg", length: "79 cm", chest: "63 cm" },
];

const POLICY_DOCS: Record<
  PolicySlug,
  { title: string; kicker: string; updatedAt: string; sections: Array<{ heading: string; body: string }> }
> = {
  privacy: {
    kicker: "BẢO VỆ DỮ LIỆU CÁ NHÂN",
    title: "Chính sách bảo mật thông tin khách hàng",
    updatedAt: "Cập nhật lần cuối: Tháng 12/2026",
    sections: [
      {
        heading: "1. Dữ liệu thu thập & Mục đích sử dụng",
        body: "TeeCraft chỉ thu thập họ tên, email, số điện thoại và địa chỉ giao hàng nhằm xác thực tài khoản, xuất hóa đơn, gửi mã OTP tra cứu đơn hàng và bàn giao cho đơn vị vận chuyển.",
      },
      {
        heading: "2. Lưu trữ an toàn & Bảo mật tra cứu",
        body: "Mật khẩu tài khoản được mã hóa một chiều an toàn; tệp thiết kế gốc và ảnh khiếu nại được lưu trữ riêng tư với đường dẫn bảo mật có thời hạn. Khi tra cứu đơn công khai qua OTP, thông tin người nhận được ẩn bớt một phần để bảo vệ quyền riêng tư.",
      },
      {
        heading: "3. Cam kết không chia sẻ trái phép",
        body: "Thông tin đơn hàng chỉ được cung cấp cho xưởng in đối tác và đơn vị giao vận trong phạm vi cần thiết để hoàn thành đơn hàng của bạn.",
      },
    ],
  },
  terms: {
    kicker: "QUY ĐỊNH MUA HÀNG POD",
    title: "Điều khoản sử dụng & Chính sách bản quyền",
    updatedAt: "Cập nhật lần cuối: Tháng 12/2026",
    sections: [
      {
        heading: "1. Sản xuất theo yêu cầu (Print-on-Demand)",
        body: "Mỗi chiếc áo tại TeeCraft được in trực tiếp ngay sau khi đơn được xác nhận (qua VNPay/VietQR hoặc COD). Vì vậy bạn chỉ có thể hủy đơn trực tiếp trước thời điểm xưởng đưa áo lên chuyền in.",
      },
      {
        heading: "2. Bảo vệ bản quyền tác giả",
        body: "100% mẫu thiết kế đều qua kiểm duyệt bản quyền trước khi mở bán. Nếu phát hiện mẫu vi phạm bản quyền sau khi bán, TeeCraft sẽ gỡ mẫu khẩn cấp, thu hồi lệnh in và hoàn tiền 100% cho khách bị ảnh hưởng.",
      },
      {
        heading: "3. Bảo hành đổi trả & Đổi size trong 7 ngày",
        body: "Hỗ trợ in lại miễn phí hoặc hoàn tiền 100% trong vòng 7 ngày kể từ khi nhận hàng đối với lỗi in ấn, giao sai mẫu hoặc hư hỏng vận chuyển. Hỗ trợ đổi size 1 lần trong 7 ngày cho mẫu danh mục có sẵn (chưa giặt, còn nguyên tem mác; khách hàng thanh toán phí ship 2 chiều).",
      },
    ],
  },
  shipping: {
    kicker: "VẬN HÀNH & GIAO NHẬN",
    title: "Chính sách vận chuyển & Giao nhận",
    updatedAt: "Cập nhật lần cuối: Tháng 12/2026",
    sections: [
      {
        heading: "1. Thời gian sản xuất & Giao hàng",
        body: "Thời gian in và kiểm tra chất lượng tại xưởng là 1–2 ngày làm việc. Giao tiêu chuẩn nhận hàng sau 3–5 ngày (Miễn phí cho đơn từ 499.000 ₫, dưới 499.000 ₫ phí 30.000 ₫); Giao nhanh nhận hàng sau 1–2 ngày (45.000 ₫).",
      },
      {
        heading: "2. Bảo hiểm hàng hóa & Giao lại",
        body: "Các đơn hàng giá trị cao được tự động kích hoạt bảo hiểm vận đơn. Đơn vị vận chuyển thực hiện tối đa 3 lần giao hàng trước khi bộ phận hỗ trợ liên hệ xác nhận lại với bạn.",
      },
    ],
  },
  sizing: {
    kicker: "THÔNG SỐ CHUẨN VIỆT NAM",
    title: "Hướng dẫn chọn kích thước áo (S – 3XL)",
    updatedAt: "Áp dụng đồng giá 0 ₫ phụ thu cho mọi kích cỡ áo thun từ S đến 3XL",
    sections: [
      {
        heading: "1. Bảng thông số Áo thun (Unisex & Regular)",
        body: "Tất cả kích cỡ từ S đến 3XL đều áp dụng đồng giá (không phụ thu thêm phí khi tăng size). Nếu mặc chưa vừa, TeeCraft hỗ trợ đổi size 1 lần trong vòng 7 ngày (áo chưa giặt, còn nguyên tem mác; khách hàng thanh toán phí vận chuyển 2 chiều).",
      },
      {
        heading: "2. Áo thun Form rộng / Heavyweight 320gsm",
        body: "Vai trễ drop-shoulder rộng hơn form tiêu chuẩn 4–5cm ở chiều ngang ngực. Bạn có thể chọn đúng size theo cân nặng để mặc rộng thoải mái, hoặc lùi 1 size nếu muốn ôm vừa.",
      },
    ],
  },
};

export function PolicyPage({
  slug,
  onSelectSlug,
  onShop,
}: {
  slug: string;
  onSelectSlug: (s: PolicySlug) => void;
  onShop: () => void;
}) {
  const safeSlug: PolicySlug = slug in POLICY_DOCS ? (slug as PolicySlug) : "privacy";
  const doc = POLICY_DOCS[safeSlug];

  return (
    <main className="tf-policy-page">
      <div
        className="tc-sh-tabs-bar"
        style={{ marginBottom: 20, flexWrap: "wrap", justifyContent: "flex-start" }}
      >
        {(
          [
            ["privacy", "Bảo mật thông tin"],
            ["terms", "Điều khoản sử dụng"],
            ["shipping", "Vận chuyển & Giao nhận"],
            ["sizing", "Bảng kích thước S–3XL"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={safeSlug === key ? "active" : ""}
            onClick={() => onSelectSlug(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <article className="tf-policy-card">
        <p className="page-kicker" style={{ margin: 0 }}>{doc.kicker}</p>
        <h1 style={{ marginTop: 6, marginBottom: 6, fontSize: 28, color: "#111111" }}>{doc.title}</h1>
        <small style={{ color: "var(--color-text-secondary)", display: "block", marginBottom: 24, fontSize: 14 }}>
          {doc.updatedAt}
        </small>

        <div style={{ display: "grid", gap: 20 }}>
          {doc.sections.map((sec, idx) => (
            <section
              key={sec.heading}
              style={{
                paddingBottom: 18,
                borderBottom: "1px solid var(--color-border)",
              }}
            >
              <h2 style={{ fontSize: 17, margin: "0 0 8px", color: "#111111" }}>{sec.heading}</h2>
              <p style={{ margin: 0, lineHeight: 1.65, color: "#333333", fontSize: 15 }}>
                {sec.body}
              </p>
              {safeSlug === "sizing" && idx === 0 && (
                <table className="tf-policy-table">
                  <thead>
                    <tr>
                      <th>Kích cỡ</th>
                      <th>Cân nặng gợi ý</th>
                      <th>Dài áo</th>
                      <th>Ngang ngực</th>
                      <th>Phụ thu size</th>
                    </tr>
                  </thead>
                  <tbody>
                    {SIZE_CHART_ROWS.map((r) => (
                      <tr key={r.size}>
                        <td><b>{r.size}</b></td>
                        <td>{r.weight}</td>
                        <td>{r.length}</td>
                        <td>{r.chest}</td>
                        <td>0 ₫ (Đồng giá)</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          ))}
        </div>

        <div style={{ marginTop: 24 }}>
          <button type="button" className="primary dark" onClick={onShop}>
            Khám phá Cửa hàng TeeCraft →
          </button>
        </div>
      </article>
    </main>
  );
}
