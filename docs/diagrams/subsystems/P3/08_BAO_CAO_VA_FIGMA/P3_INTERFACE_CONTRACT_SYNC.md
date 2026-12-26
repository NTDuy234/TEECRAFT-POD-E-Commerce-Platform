# PHỤ LỤC ĐỒNG BỘ HỢP ĐỒNG LIÊN PHÂN HỆ — PHÂN HỆ P3

**Phân hệ:** P3 – Kiểm duyệt bản quyền & Đồng bộ xưởng (`F – Fulfillment & Admin`)  
**Trạng thái tài liệu & sơ đồ gốc:** Bảo toàn **100% nguyên bản** 6 `.drawio` + 1 `.bpmn` + 7 `.png` + `p3_db_migration.sql` từ `P3_DELIVERABLES/` (đã kiểm toán PASS, 0 byte thay đổi).

## 1. Khớp nối 4 Hợp đồng Liên phân hệ (Interface Contracts)
1. **P1 ↔ P3 (Kiểm duyệt & Takedown):**
   - P1 phát yêu cầu duyệt (`Design.Submitted`) kèm `design_version_id` (`UUID`), `file_key` (MinIO private), `file_hash` (`SHA-256`), `dpi >= 300`.
   - P3 ghi `approvals` (`Pending | Approved | Rejected`) & `approval_logs` (`SUBMITTED | APPROVED | REJECTED | RESUBMITTED | TAKEDOWN`); phát `approval.approved` / `approval.rejected` để P1 cập nhật `Design.Published` / `Design.Rejected`.
   - Hậu kiểm `design.takedown` chuyển `Design.TakenDown` (P1) và ẩn ngay khỏi Storefront P2.
2. **P2 ↔ P3 (Đơn hàng, Auto-approve & Hủy 2 pha `REVOKE_ORDER`):**
   - **MVP Core:** Đơn hàng chỉ gồm mẫu `Published` sau `Payment.Success` được P2/SYSTEM auto-approve (`Order.Approved`, `actor = SYSTEM`) và gửi P3 (`UC-F02`). P3 kiểm tra Pre-flight và tạo `ProductionOrder`.
   - **`[PHASE 2]` (`UC-C09`):** Đơn hàng có artwork khách tự tải lên (`Order.PendingApproval`) đi qua hàng đợi duyệt cấp đơn (`approvals.target_type = 'ORDER'`). Nếu từ chối, P3 ghi `Approval.Rejected` và báo P2 cập nhật `Order.Rejected`.
   - **Đồng bộ tiến độ sản xuất:** Khi nhận callback hợp lệ tại `POST /api/partner/callback`, P3 cập nhật `ProductionOrder` (`InProduction` / `Packed`) và gọi **`OrderProductionStatusPort`** của P2 để P2/Port đồng bộ `Order.status = InProduction | Packed` (không ghi chéo SQL tùy tiện ngoài hợp đồng Port).
   - **Hủy đơn 2 pha (`REVOKE_ORDER` – `UC-F05`):** P2/P4 (`UC-C07`) gọi `IOrderRevokePort` sang P3. Nếu xưởng trả `200 OK {revoked: true}` → P3 ghi `ProductionOrder.Revoked` và phát `production.order.revoked` để P2 ghi `Order.Canceled` (và P4/P2 hoàn tiền qua `IPaymentRefundPort`). Nếu xưởng trả `409 Conflict (ALREADY_PRINTING)` → P3 giữ nguyên trạng thái sản xuất, **KHÔNG retry hủy**, trả `409` về P2/P4.
3. **P3 → P4 & P2 (Bàn giao đóng gói & Sự cố bản quyền `DL-07`):**
   - Khi đạt `Packed`, P3 phát sự kiện **`production.order.packed`** gồm: `{production_order_id, partner_order_id, order_id, order_code, packed_at, items, shipping_address_ref}` (`shipping_address_ref` ánh xạ trực tiếp tới `orders.shipping_address_ref` / `orders.shipping_address_snapshot` của P2).
   - Trường hợp **DL-07** (mẫu bị `TakenDown` khi đơn đã `InProduction` hoặc `Packed`): P3 không tự hủy/hoàn tiền ngang; P3 lập hồ sơ sự cố kèm `evidence_url` gửi P4 tạo `ReturnRequest` (`reason_code = COPYRIGHT_TAKEDOWN`, `fault_party = DESIGNER_TEECRAFT`) để P4 phối hợp P2 thực thi hoàn tiền 100% qua `IPaymentRefundPort`.

## 2. Đồng bộ KPI & Ranh giới 7 bảng P3
- **KPI toàn hệ thống gắn với P3:** Góp phần đạt mục tiêu **400–600 đơn / 3 tháng đầu**, giữ tỷ lệ đơn in lỗi **< 2%**, tự động hóa đồng bộ 100% đơn `Approved` sang xưởng với độ tin cậy Webhook (`15s timeout`, `3×5 phút retry`, `idempotency_key`).
- **7 bảng độc quyền P3 (`UUID`):** `approvals`, `approval_logs`, `partners`, `production_orders`, `production_items`, `production_status_history`, `webhook_logs` (gồm `partner_id` FK cho đa xưởng/Failover).
