# PHỤ LỤC ĐỒNG BỘ HỢP ĐỒNG LIÊN PHÂN HỆ — PHÂN HỆ P1

**Phân hệ:** P1 – Thư viện & Xuất bản mẫu thiết kế (`D – Designer / Creative`)  
**Trạng thái tài liệu & sơ đồ gốc:** Bảo toàn 100% 5 `.drawio` + 1 `.bpmn` + 6 `.png` từ `P1_DELIVERABLES/` (0 byte thay đổi).

## 1. Hợp đồng P1 ↔ P3 (Kiểm duyệt bản quyền & Hậu kiểm)
- **P1 → P3 (`approval.requested`):** Khi Designer hoàn tất Upload Wizard 3 bước (`Design.status = Submitted`), P1 gửi DTO gồm `design_id`, `version_id` (`UUID`), `file_key` (MinIO Private Bucket), `file_hash` (`SHA-256`), `dpi` (`>= 300`), `width_px`, `height_px`, `title`, `tags`, `license`.
- **P3 → P1 (`approval.approved` / `approval.rejected`):** P3 sở hữu ghi `approvals` & `approval_logs` (`SUBMITTED | APPROVED | REJECTED | RESUBMITTED | TAKEDOWN`). P1 lắng nghe kết quả và tự cập nhật `designs.status` (`Published` hoặc `Rejected`). Khi bị `Rejected`, Designer bắt buộc tạo `design_versions` mới `v(n+1)` (không ghi đè bản cũ).
- **P3 → P1 (`design.takedown`):** Payload `{design_id, version_id, reason_code, evidence_url, takedown_at}`. P1 chuyển `designs.status = TakenDown` (trạng thái cuối MVP) và thông báo P2 ẩn ngay mẫu khỏi Storefront.

## 2. Hợp đồng P1 → P2 (Xuất bản Catalog & Component `mockup-canvas`)
- **Sự kiện `Design.Published`:** Payload chuẩn `{design_id, version_id, mockup_id, blank_product_id, title, base_price, tags, published_at}`. P2 chỉ đọc dữ liệu P1 và quản lý bảng `products` + `product_variants` (tồn kho/size/màu/giá bán). P1 không ghi bảng của P2; P2 không sửa bảng của P1.
- **Component dùng chung:** P1 cung cấp `mockup-canvas` ở chế độ **read-only** cho P2 hiển thị trên PDP (`UC-C03`).

## 3. Ranh giới 8 bảng P1 (trong tổng 35 bảng toàn hệ thống)
- 8 bảng độc quyền P1: `designer_profiles`, `categories`, `tags`, `design_tags`, `designs`, `design_versions`, `mockups`, `blank_products`.
- Tham chiếu ngoài: `designer_profiles.user_id → users(user_id)` (thuộc Identity/P2, kiểu `UUID`).
- Mục tiêu KPI gắn liền: `400–600 đơn / 3 tháng đầu`, ~500 mẫu seed chuẩn hóa `source_url` & `license`.
- Phạm vi `[PHASE 2]`: Khách hàng tự upload artwork ở cấp đơn (`UC-C09`), Counter-Notice khôi phục mẫu `TakenDown`, chia hoa hồng ví Designer thật.
