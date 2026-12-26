# TeeCraft — Nền tảng TMĐT Print-on-Demand (EC312 · Nhóm 3 · 9.5/10)

Hệ thống thương mại điện tử **Print-on-Demand (POD)** xây dựng từ đầu theo kiến trúc **Layered Architecture + Modular Monolith**, đồng bộ toàn diện 4 phân hệ **P1 – P2 – P3 – P4** cùng cơ sở dữ liệu PostgreSQL chuẩn hóa 3NF và triển khai thực tế trên Cloud.

- **Live Demo (Frontend — Cloudflare Pages):** https://teecraft.pages.dev/
- **Backend API (Render + Neon PostgreSQL):** https://teecraft-api-kffm.onrender.com
- **Figma Reference UI:** https://www.figma.com/make/HMFttvu8zX7BF1VB4BUDsY
- **Báo cáo Final (PDF):** [EC312.R12_Nhom3_TEECRAFT_BaoCaoDoAn.pdf](docs/report/EC312.R12_Nhom3_TEECRAFT_BaoCaoDoAn.pdf)
- **Slide Bảo vệ (PDF):** [TEECRAFT_BaoVe_DoAn_EC312_Nhom3.pdf](docs/report/TEECRAFT_BaoVe_DoAn_EC312_Nhom3.pdf)

---

## Tài khoản Demo Trực tuyến

Mật khẩu chung cho toàn bộ tài khoản demo: `teecraft123`

| Vai trò | Email | Cổng truy cập | Phạm vi chức năng |
| --- | --- | --- | --- |
| **Customer** | `minhanh@example.com` | `/` | Mua sắm, chọn biến thể/mockup, đặt đơn COD/VNPay, tra cứu OTP, gửi đổi trả |
| **Designer** | `linh.nguyen@studio.vn` | `/designer` | Upload Wizard 3 bước, kiểm định PNG/SVG >= 300 DPI, gửi duyệt & theo dõi hoa hồng |
| **Ops (Xưởng in)** | `ops@teecraft.vn` | `/factory` | Tiếp nhận lệnh sản xuất (`Acknowledged` → `InProduction` → `Packed`), đối soát công nợ |
| **Reviewer** | `reviewer@teecraft.vn` | `/admin` | Kiểm duyệt bản quyền SHTT 5 tiêu chí qua Signed URL, Notice & Takedown |
| **Admin** | `admin@teecraft.vn` | `/admin` | Toàn quyền quản trị, giao vận 3PL, duyệt hoàn tiền, sổ cái 4 bên & Escrow T+7 |

---

## Điểm nổi bật kỹ thuật

- **Modular Monolith + Layered Architecture:** Tách biệt ranh giới dữ liệu Single-Writer giữa 4 phân hệ **P1 (Designer)**, **P2 (Storefront/Order/Payment)**, **P3 (Moderation/Fulfillment)** và **P4 (Logistics/After-sales/Finance)**; giao tiếp qua Application Port & Domain Event.
- **Đồng bộ Xưởng in & 3PL an toàn:** Outbound Webhook kèm `Idempotency-Key`, timeout 15s + retry backoff, xác thực inbound `POST /api/partner/callback` bằng chữ ký HMAC-SHA256 + timestamp, và hủy đơn 2 pha `REVOKE_ORDER` (`200 OK` vs `409 ALREADY_PRINTING`).
- **Sổ cái 4 bên Append-Only & Escrow T+7:** Hạch toán bất biến doanh thu đơn hàng, chi phí xưởng in, cước 3PL, phí cổng thanh toán (`GATEWAY_FEE = 0` với COD), hoa hồng Designer giữ 7 ngày (`ON_HOLD` → `AVAILABLE`), payout định kỳ và cấn trừ lỗi (`FAULT_PARTY` / `DESIGNER_CLAWBACK`).
- **Hồ sơ thiết kế chuẩn hóa 1:1:** Đầy đủ **36 sơ đồ trắng đen** (BPMN 2.0, Activity, Use Case, Class, Sequence, State Machine, ERD) đồng bộ với mã nguồn thực thi.

---

## Cấu trúc thư mục

```text
.
├── teecraft-web-app/          # Frontend (React 18 + Vite + TypeScript + Tailwind CSS)
├── teecraft-api/              # Backend Modular Monolith (Node.js + Express + TypeScript + PostgreSQL + BullMQ)
├── teecraft-mock-partners/    # Dịch vụ giả lập Xưởng in & 3PL (HMAC Webhook / Callback)
├── infra/                     # Docker, PostgreSQL schema (01_schema.sql), seed (02_seed.sql) & migrations
├── docs/
│   ├── report/                # Báo cáo đồ án Final (PDF/DOCX) & Slide bảo vệ (PDF/PPTX)
│   ├── diagrams/              # 36 sơ đồ kỹ thuật chuẩn hóa (.drawio, .bpmn, .png) cho P1–P4 & toàn hệ thống
│   ├── specs/                 # Đặc tả Figma, ma trận UI/UX, báo cáo kiểm toán, khảo sát & tài liệu môn học
│   └── DEPLOY.md              # Hướng dẫn triển khai Cloudflare Pages + Render + Neon
├── tools/
│   └── crawler/               # Công cụ hỗ trợ thu thập dữ liệu mẫu
├── docker-compose.yml         # Chạy toàn bộ stack local (Dev)
├── docker-compose.prod.yml    # Cấu hình Docker Production
└── render.yaml                # Render Blueprint cho Backend + Redis
```

---

## Khởi chạy nhanh (Local)

### 1. Chạy bằng Docker Compose (Khuyên dùng)
```powershell
docker compose up -d
```

### 2. Chạy riêng Backend & Frontend
Yêu cầu **Node.js >= 20**:
```powershell
# Backend API
cd teecraft-api
npm install
npm run dev

# Frontend Web App
cd teecraft-web-app
npm install
npm run dev
```
Xem thêm hướng dẫn triển khai cloud tại [docs/DEPLOY.md](docs/DEPLOY.md).
