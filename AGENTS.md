# Quy chuẩn Thiết kế & Đồng bộ Hệ thống TeeCraft (Nhóm 3 – EC312)

Áp dụng cho toàn bộ 4 phân hệ **P1 (Designer), P2 (Storefront/Order/Payment), P3 (IP Moderation & Fulfillment), P4 (After-sales/Shipping/Returns)** khi xây dựng và hợp nhất bài báo cáo bản Build từ đầu (Layered Architecture + Modular Monolith).

## 1. Cấu trúc tệp sơ đồ gọn chuẩn (1 file nguồn + 1 ảnh PNG)
- **BPMN 2.0:** Chỉ giữ 01 file `.bpmn` (chuẩn XML Camunda Modeler / draw.io) + 01 file `.png`.
- **Use Case, Class, Sequence, State Machine, ERD:** Chỉ giữ 01 file `.drawio` (uncompressed XML) + 01 file `.png`.
- Không tạo dư bản sao `.puml`, `.mmd`, `.dbml` trùng lặp nếu không được yêu cầu riêng.

## 2. Quy chuẩn thẩm mỹ & hình học sơ đồ (Bắt buộc)
- **Trắng đen tuyệt đối:** Nền trắng đặc `#FFFFFF` (4 góc = `(255, 255, 255)`), toàn bộ viền, chữ, mũi tên, nhãn dùng màu đen `#000000` (`non_bw = 0`), đủ dấu tiếng Việt.
- **Bố cục chuẩn mực:** Tính kích thước khung để chữ không tràn viền; chia làn/lưới thoáng; mũi tên bám đúng trung điểm cạnh (hoặc 4 đỉnh hình thoi), đi thẳng tối đa, 0 chồng chéo dây, 0 cắt ngang hộp nội dung, 0 đè chữ.

## 3. Bảo toàn file thành viên đã chỉnh tay
- Khi người dùng đã chỉnh sửa file `.drawio` hoặc `.bpmn`: **TUYỆT ĐỐI KHÔNG** chạy lại script sinh/sửa tọa độ ghi đè lên file gốc. Phải đối chiếu `SHA-256` của file nguồn trước và sau khi xuất ảnh (0 byte thay đổi).
- Mọi thao tác lọc Dark Mode (nếu có) chỉ thực hiện trên bản sao tạm ngoài thư mục sản phẩm.

## 4. Ranh giới dữ liệu liên phân hệ & Từ khóa cấm
- Tôn trọng tuyệt đối quyền sở hữu bảng DB giữa P1–P4 (giao tiếp qua Port / Domain Event, không ghi thẳng chéo bảng phân hệ khác) và tách bạch **MVP Core** với **`[PHASE 2]`**.
- Cấm xuất hiện trong tài liệu/sơ đồ sản phẩm:
  - Dùng `Shopify`, `Haravan`, `TeeCraft Addon` làm nền tảng lõi (TeeCraft theo bản Build từ đầu; chỉ được nhắc nếu ở bảng so sánh đối thủ hoặc trích dẫn tham khảo).
  - Endpoint cũ `/api/webhooks/factory` (chuẩn P3 là `POST /api/partner/callback`).
  - KPI cũ `100 đơn` (chuẩn mục tiêu là `400–600 đơn`).
  - Trạng thái sai của `ProductionOrder` (`Canceled`, `Submitted`, `Paused`, `Shipped`, `Completed`); tên file không tồn tại (`tl tk.docx`) hoặc suy diễn từ file ghi âm (`.m4a`).

## 5. Kỹ năng chuyên trách đi kèm
- Khi vẽ sơ đồ mới, xuất lại ảnh `.png` 1:1 từ `.drawio`/`.bpmn`, đóng gói báo cáo Word hoặc kiểm toán đồng bộ cả nhóm P1–P4, kích hoạt skill **`teecraft-diagram-sync`** tại `.agents/skills/teecraft-diagram-sync/SKILL.md`.
