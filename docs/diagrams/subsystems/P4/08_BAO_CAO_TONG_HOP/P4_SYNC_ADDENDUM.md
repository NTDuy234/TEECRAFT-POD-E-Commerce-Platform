# PHỤ LỤC ĐỒNG BỘ HỢP ĐỒNG LIÊN PHÂN HỆ — PHÂN HỆ P4

**Phân hệ:** P4 – Giao hàng, Tra cứu OTP & Đổi trả–Hoàn tiền (`F + C Hậu mãi`)  
**Sinh viên phụ trách:** Nguyễn Đức Duy (MSSV: 24520385) | **Trạng thái file nguồn vector gốc:** Bảo toàn 100% 8 `.drawio` + 1 `.bpmn` từ `P4/Đức Duy/NguyenDucDuy_P4/` (0 byte thay đổi) và xuất lại 9/9 PNG chuẩn `2.5x` đồng đều với P1–P3.

## 1. Các điểm đã đồng bộ hóa với P1, P2, P3
1. **Tách bạch MVP Core vs `[PHASE 2]`:** MVP dùng `Mock3PLAdapter` (`I3PLAdapter`); tích hợp `GHNAdapter`/`GHTKAdapter`, tự động tạo lệnh `REPRINT` sang P3 và xử lý hoàn tiền cho đơn từ chối của `UC-C09 [PHASE 2]` được đánh dấu `[PHASE 2]`.
2. **Đồng bộ KPI toàn đồ án:** `400–600 đơn / 3 tháng đầu` và giảm `>= 50%` yêu cầu hỏi tiến độ.
3. **Chuẩn hóa Port cập nhật `Order` với P2:** P4 sử dụng **`IOrderAfterSalesPort`** để cập nhật `Order.Shipping` / `Order.Completed` / `Order.Refunded` và **`IPaymentRefundPort`** để P2 xác nhận `Payment.Refunded` trước khi chuyển `Order.Refunded`.
4. **Chuẩn hóa bàn giao P3 → P4:** Tiếp nhận `production.order.packed` kèm `shipping_address_ref` (khớp `orders.shipping_address_ref` / `shipping_address_snapshot` ở P2), tra cứu theo `orders.order_code`, gọi `IOrderRevokePort` (`UC-F05`) khi hủy, và hỗ trợ sự cố **`DL-07`** (`COPYRIGHT_TAKEDOWN` / `DESIGNER_TEECRAFT`) bỏ qua giới hạn 7 ngày sau giao.
5. **Khớp mã Sequence Diagram với Outline:** `S5` (`p4_seq_s5_track_otp`), `S6` (`p4_seq_s6_return_refund`), và sơ đồ bổ sung `S7` (`p4_seq_s7_shipment_cancel`).
