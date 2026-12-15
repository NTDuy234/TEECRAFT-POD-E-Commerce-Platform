export type PolicySlug = "privacy" | "terms" | "shipping" | "sizing";

const POLICY_DOCS: Record<
  PolicySlug,
  { title: string; kicker: string; updatedAt: string; sections: Array<{ heading: string; body: string }> }
> = {
  privacy: {
    kicker: "TUÂN THỦ NGHỊ ĐỊNH 13/2023/NĐ-CP",
    title: "Chính sách bảo mật dữ liệu cá nhân",
    updatedAt: "Cập nhật lần cuối: Tháng 12/2026",
    sections: [
      {
        heading: "1. Dữ liệu thu thập & Mục đích xử lý",
        body: "TeeCraft chỉ thu thập họ tên, email, số điện thoại và địa chỉ giao hàng nhằm xác thực tài khoản, xuất hóa đơn, gửi mã OTP tra cứu đơn hàng và bàn giao vận chuyển 3PL.",
      },
      {
        heading: "2. Lưu trữ bảo mật & Quyền của chủ thể dữ liệu",
        body: "Mật khẩu được băm bằng scrypt kèm salt ngẫu nhiên 16 byte; tệp thiết kế gốc và ảnh khiếu nại được lưu tại bucket riêng tư với Signed URL giới hạn thời hạn (15 phút – 24 giờ). Khi tra cứu công khai qua OTP, thông tin người nhận được che PII theo chuẩn NĐ 13/2023.",
      },
      {
        heading: "3. Không chia sẻ trái phép bên thứ ba",
        body: "Dữ liệu đơn hàng chỉ được truyền sang xưởng in đối tác và đơn vị giao vận theo phạm vi cần thiết để hoàn thành đơn in theo yêu cầu (POD).",
      },
    ],
  },
  terms: {
    kicker: "QUY ĐỊNH GIAO DỊCH POD",
    title: "Điều khoản sử dụng & Chính sách bản quyền",
    updatedAt: "Cập nhật lần cuối: Tháng 12/2026",
    sections: [
      {
        heading: "1. Sản xuất theo yêu cầu (Print-on-Demand)",
        body: "Mỗi chiếc áo tại TeeCraft được in trực tiếp ngay sau khi đơn được duyệt (thanh toán thành công hoặc COD). Vì vậy khách hàng chỉ có thể hủy trực tiếp trước khi xưởng in đưa lên chuyền sản xuất.",
      },
      {
        heading: "2. Bảo vệ Sở hữu trí tuệ (DL-07)",
        body: "100% mẫu thiết kế phải qua kiểm duyệt SHTT 5 tiêu chí. Nếu phát hiện mẫu vi phạm bản quyền sau khi bán, TeeCraft sẽ gỡ mẫu khẩn cấp (DL-07), thu hồi lệnh in và hoàn tiền 100% cho khách bị ảnh hưởng.",
      },
      {
        heading: "3. Chính sách bảo hành đổi trả 7 ngày",
        body: "Hỗ trợ In lại miễn phí hoặc Hoàn tiền 100% trong 7 ngày từ thời điểm 3PL giao thành công đối với lỗi in DTG, giao sai màu/size/mặt in hoặc hư hỏng vận chuyển. Không áp dụng hoàn trả cho trường hợp đổi ý hoặc chọn nhầm size.",
      },
    ],
  },
  shipping: {
    kicker: "VẬN HÀNH XƯỞNG IN & 3PL",
    title: "Chính sách vận chuyển & Giao nhận",
    updatedAt: "Cập nhật lần cuối: Tháng 12/2026",
    sections: [
      {
        heading: "1. Thời gian sản xuất & Giao hàng",
        body: "Thời gian in và kiểm tra chất lượng DTG tại xưởng đối tác là 1–2 ngày làm việc. Giao tiêu chuẩn nhận hàng sau 3–5 ngày (Miễn phí cho đơn từ 499.000 ₫, dưới 499.000 ₫ phí 30.000 ₫); Giao nhanh nhận hàng sau 1–2 ngày (45.000 ₫).",
      },
      {
        heading: "2. Bảo hiểm hàng hóa & Giao thất bại",
        body: "Các đơn hàng có giá trị cao (> 4 lần phí vận chuyển) được kích hoạt bảo hiểm vận đơn tự động. Đơn vị vận chuyển thực hiện tối đa 3 lần phát hàng trước khi chuyển cảnh báo hỗ trợ G4.",
      },
    ],
  },
  sizing: {
    kicker: "THÔNG SỐ CHUẨN VIỆT NAM & STREETWEAR",
    title: "Hướng dẫn chọn kích thước áo (S – 3XL)",
    updatedAt: "Áp dụng cho Tee, Hoodie & Áo khoác TeeCraft",
    sections: [
      {
        heading: "1. Áo thun Cổ tròn / Tay dài (Regular & Unisex)",
        body: "Size S (< 55kg, dài 66cm, ngang 48cm) · Size M (55–65kg, dài 69cm, ngang 51cm) · Size L (66–75kg, dài 72cm, ngang 54cm) · Size XL (76–85kg, dài 75cm, ngang 57cm, +20k) · Size 2XL (86–95kg, dài 77cm, ngang 60cm, +35k) · Size 3XL (> 95kg, dài 79cm, ngang 63cm, +45k).",
      },
      {
        heading: "2. Form rộng Oversize / Heavyweight Boxy",
        body: "Vai trễ drop-shoulder rộng hơn form tiêu chuẩn 4–5cm ở chiều ngang ngực. Bạn có thể chọn đúng size theo cân nặng để mặc rộng đường phố, hoặc lùi 1 size nếu muốn ôm vừa.",
      },
      {
        heading: "3. Phôi nặng Hoodie / Sweatshirt / Áo khoác Bomber & Coach",
        body: "Nỉ bông 400gsm và vải dù Twill có bo gân và lớp lót; nếu bạn thường mặc áo trong dày hoặc thích layering, nên tăng 1 size từ bảng Áo thun Cổ tròn.",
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
    <main className="confirmation-page" style={{ maxWidth: 880 }}>
      <div
        className="tc-sh-tabs-bar"
        style={{ marginBottom: 20, flexWrap: "wrap", justifyContent: "flex-start" }}
      >
        {(
          [
            ["privacy", "Bảo mật NĐ 13"],
            ["terms", "Điều khoản & SHTT"],
            ["shipping", "Vận chuyển 3PL"],
            ["sizing", "Bảng Size S–3XL"],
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

      <article className="admin-surface" style={{ padding: 30, borderRadius: "var(--radius-md)" }}>
        <p className="page-kicker">{doc.kicker}</p>
        <h1 style={{ marginTop: 4, marginBottom: 6 }}>{doc.title}</h1>
        <small style={{ color: "var(--color-text-secondary)", display: "block", marginBottom: 22 }}>
          {doc.updatedAt}
        </small>

        <div style={{ display: "grid", gap: 18 }}>
          {doc.sections.map((sec) => (
            <section
              key={sec.heading}
              style={{
                paddingBottom: 16,
                borderBottom: "1px solid var(--color-border)",
              }}
            >
              <h2 style={{ fontSize: 16, marginBottom: 6 }}>{sec.heading}</h2>
              <p style={{ margin: 0, lineHeight: 1.65, color: "var(--color-text-secondary)" }}>
                {sec.body}
              </p>
            </section>
          ))}
        </div>

        <div style={{ marginTop: 22 }}>
          <button type="button" className="primary dark" onClick={onShop}>
            Khám phá Cửa hàng TeeCraft →
          </button>
        </div>
      </article>
    </main>
  );
}
