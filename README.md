# TeeCraft — Sàn TMĐT Print-on-Demand (Nhóm 3 – EC312)

Hệ thống thương mại điện tử **Print-on-Demand (POD)** xây dựng theo kiến trúc **Layered Architecture + Modular Monolith**, tích hợp **35 bảng CSDL** chuẩn hóa theo nguyên tắc Single-Writer giữa 4 phân hệ **P1 – P2 – P3 – P4**.

- **Figma Make Reference UI (bản FINAL CLEAN):** https://www.figma.com/make/HMFttvu8zX7BF1VB4BUDsY
- **GitHub Repository:** https://github.com/NTDuy234/TEECRAFT-POD-E-Commerce-Platform

---

## Cập nhật dữ liệu xưởng in

PostgreSQL mới chạy tự động migration khi Docker khởi tạo dữ liệu. Với volume có sẵn, chạy một lần từ thư mục gốc trước khi khởi động API để thêm bảng yêu cầu hủy của P3. Lệnh dùng tên container, người dùng và database mặc định của môi trường phát triển.

```powershell
docker cp ./infra/postgres/migrations/20261223_factory_revoke_requests.sql teecraft-postgres:/tmp/factory_revoke.sql
docker exec teecraft-postgres psql -v ON_ERROR_STOP=1 -U teecraft -d teecraft_db -f /tmp/factory_revoke.sql
```

## Cấu trúc thư mục

- `TEECRAFT_FINAL_PACKAGE/` — Bộ hồ sơ đồ án hợp nhất cuối cùng:
  - `03_FINAL_DELIVERABLES/TEECRAFT_BAO_CAO_DO_AN_NHOM.docx` — Báo cáo đồ án nhóm hoàn chỉnh (đã đồng bộ 31 sơ đồ trắng đen chuẩn mực).
  - `TEECRAFT_UNIFIED_FIGMA_SPEC.md`, `TEECRAFT_UI_UX_BENCHMARK_MATRIX.md`, `FINAL_GROUP_AUDIT_REPORT.md` — Đặc tả UI/UX, ma trận đối chiếu và biên bản kiểm toán nhóm.
  - Script & file SQL hợp nhất **35 bảng**, bộ sơ đồ `.drawio` / `.bpmn` và ảnh `.png` 1:1.
- `teecraft-web-app/` — Mã nguồn giao diện tham chiếu Figma Make (React + TypeScript + Vite + Tailwind CSS).
- `UI_UX_COMPARISON/` — Tài liệu và ảnh chụp đối chiếu giao diện 1:1.
- `AGENTS.md`, `FIGMA_SYNC_PLAN.md`, `project-rubric.md`, `project-template.md` — Quy chuẩn thiết kế, kế hoạch đồng bộ và tiêu chí đánh giá.

---

## Chạy thử giao diện tham chiếu (`teecraft-web-app`)

Yêu cầu Node.js >= 18:

```bash
cd teecraft-web-app
npm install
npm run dev
```

Build kiểm tra TypeScript & bundle production:

```bash
npm run build
```

---

## Quy trình làm việc nhóm (4 thành viên)

Mỗi thành viên clone repo và tách nhánh riêng theo đúng ranh giới phân hệ trên `main` (không sửa trực tiếp vào `main`, tạo Pull Request khi hoàn thành):

```bash
git clone https://github.com/NTDuy234/TEECRAFT-POD-E-Commerce-Platform.git
cd TEECRAFT-POD-E-Commerce-Platform
git checkout -b feat/p1-designer
```

| Phân hệ | Nhánh Git | Phạm vi phụ trách |
| --- | --- | --- |
| **P1** | `feat/p1-designer` | Designer Portal (`/designer/*`), Upload Wizard 3 bước, Mockup Editor 2D |
| **P2** | `feat/p2-storefront` | Storefront (`/shop`, `/cart`, `/checkout`), luồng đặt hàng & thanh toán |
| **P3** | `feat/p3-fulfillment` | Kiểm duyệt SHTT (`/admin/review`), Điều phối xưởng (`/admin/production`), `POST /api/partner/callback` |
| **P4** | `feat/p4-aftersales` | Tra cứu OTP (`/track`), Đổi/Trả (`/returns`), Giao vận (`/admin/shipments`), Hoàn tiền (`/admin/returns`), Phôi áo (`/admin/catalog`) |
