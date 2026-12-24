# MA TRẬN TRUY VẾT, TỪ ĐIỂN TRẠNG THÁI & HỢP ĐỒNG TOÀN HỆ THỐNG TEECRAFT

- **Dự án:** Hệ thống Thương mại điện tử B2C Print-on-Demand **TeeCraft** (EC312 – Nhóm 3)
- **Kiến trúc mục tiêu:** Build từ đầu (**Layered Architecture + Modular Monolith**), 4 phân hệ độc lập quyền ghi dữ liệu (**P1, P2, P3, P4**), CSDL **PostgreSQL (38 bảng: 35 bảng cốt lõi + 3 bảng mở rộng P2, 100% UUID)**, hàng đợi **Redis + BullMQ**, lưu trữ tệp **MinIO/S3**.
- **KPI giả định mục tiêu:** **400–600 đơn hàng / 3 tháng đầu**; tỷ lệ chuyển đổi (CR) **2,0–2,5%**; tỷ lệ đơn in lỗi **< 2%**; giảm **≥ 50%** yêu cầu hỏi tiến độ CSKH.
- **Nguồn chuẩn đối chiếu:** Biên bản chốt điểm chung `18/11/2026` → Outline Báo cáo bản Build → `01_SUBSYSTEMS_SYNCED/P1..P4/`.

---

## 1. Danh mục Yêu cầu Chức năng (31 FR) & Phi chức năng (17 NFR) Toàn Hệ Thống

### 1.1. Bảng Yêu cầu Chức năng (FR – 31 mã)

| Mã FR | Phân hệ / QT | Tên yêu cầu | Mô tả & Tiêu chí chấp nhận | Phạm vi |
|:---|:---:|:---|:---|:---:|
| `FR-D-01` | D (`P1`) | Tài khoản Designer | Đăng ký/đăng nhập RBAC (`DESIGNER`), quản lý hồ sơ `designer_profiles` (`ACTIVE`/`SUSPENDED`). | MVP Core |
| `FR-D-02` | D (`P1`) | Upload thiết kế | Tải lên `PNG` nền trong suốt hoặc `SVG`, dung lượng `≤ 20 MB`; mỗi lần tải tạo `design_versions` mới (`version_no` tăng tuần tự), lưu kho riêng MinIO/S3. | MVP Core |
| `FR-D-03` | D (`P1`) | Kiểm tra file tự động | Tự động kiểm tra 5 tiêu chí: định dạng `PNG`/`SVG`, `≤ 20 MB`, `≥ 2400×2400 px`, `≥ 300 DPI`, trùng `SHA-256` (`file_hash`); trả mã lỗi chi tiết. | MVP Core |
| `FR-D-04` | D (`P1`) | Mockup Convert (2D & 3D) | Ghép thiết kế lên phôi áo `BlankProduct` (`FRONT`/`BACK`, màu áo, `offset_x`, `offset_y`, `scale`, `rotation_deg`), hỗ trợ xem trước 3D 360° tại Studio P1; render `< 3 giây` (`NFR-01`); cung cấp `mockup-canvas` 2D read-only cho P2. | MVP Core |
| `FR-D-05` | D (`P1`) | Quản lý thư viện mẫu | Gắn danh mục `categories`, `tags`, `base_price`, khai báo `license`, lọc theo 6 trạng thái `Design`. | MVP Core |
| `FR-D-06` | D (`P1`) | Gửi duyệt & theo dõi kết quả | Chuyển `Design.Submitted`, phát `approval.requested` sang P3; nhận kết quả `Published`/`Rejected`/`TakenDown`; sửa lỗi tạo version mới `v(n+1)` không ghi đè bản cũ. | MVP Core |
| `FR-D-07` | D (`P1`) | Import hàng loạt (Admin) | Import ~500 mẫu seed từ CSV/JSON + ảnh (`source_type = SEED_IMPORT`), bắt buộc lưu `source_url`, `license`, dedupe `SHA-256`. | MVP Core |
| `FR-C-01` | C (`P2`) | Đăng ký, Đăng nhập & Địa chỉ | Đăng ký/đăng nhập email/SĐT, quên mật khẩu, sổ địa chỉ `addresses`, bắt buộc tick đồng thuận dữ liệu cá nhân (`consent_nd13_at`), RBAC 5 vai trò. | MVP Core |
| `FR-C-02` | C (`P2`) | Duyệt, lọc & tìm kiếm Catalog | Catalog ~500 mẫu `Published`, 24 mẫu/trang; lọc danh mục, giá, màu, phôi, từ khóa; ẩn ngay mẫu `TakenDown`. | MVP Core |
| `FR-C-03` | C (`P2`) | Chi tiết sản phẩm (PDP) | Hiển thị mockup đa góc (`mockup-canvas` read-only từ P1), chất liệu phôi, bảng size theo `BlankProduct` và chính sách đổi trả 7 ngày. | MVP Core |
| `FR-C-04` | C (`P2`) | Chọn biến thể & ướm Mockup | Chọn size, màu áo, mặt in; kiểm tra cờ `is_available` của `product_variants` trước khi thêm giỏ. | MVP Core |
| `FR-C-05` | C (`P2`) | Quản lý giỏ hàng | Thêm/sửa số lượng (`1..99`)/xóa dòng `cart_items`; tính tạm tính & phí giao hàng dự kiến; đồng bộ theo tài khoản. | MVP Core |
| `FR-C-06` | C (`P2`) | Checkout & Snapshot đơn | Rà soát giỏ (`Published` & `is_available`), chọn địa chỉ chốt `shipping_address_ref` + `shipping_address_snapshot`, bắt buộc tích đồng ý chính sách đổi trả 7 ngày. | MVP Core |
| `FR-C-07` | C (`P2`) | Thanh toán online, COD & IPN | Tích hợp VNPay/MoMo/VietQR sandbox qua `IPaymentGateway` (tách Return URL với IPN HMAC) và hỗ trợ **COD** cho đơn mẫu `Published` có sẵn (`<= 1.000.000đ`, `Payment.Pending` → `Success` khi 3PL giao thành công). | MVP Core |
| `FR-C-08` | C (`P4`) | Tra cứu tiến độ qua OTP (`/track`) | Nhập `order_code` + Email → OTP 6 số (`otp_hash`, 5 phút) → Timeline hợp nhất P3 + P4 trong `≤ 2 giây`. | MVP Core |
| `FR-C-09` | C (`P4→P3`) | Yêu cầu hủy đơn trước khi in | Nút hủy mở khi `Order = Approved` và `ProductionOrder < InProduction`; P4 gọi `IOrderRevokePort` (`REVOKE_ORDER` sang P3); P2 chỉ ghi `Order.Canceled` khi P3 xác nhận `200 OK`. | MVP Core |
| `FR-C-10` | C (`P4`) | Yêu cầu đổi/trả hàng (`/returns`) | Gửi trong `<= 7 ngày` từ `delivered_at`, chọn `reason_code`, `resolution_type` (`REFUND`/`REPRINT`), bắt buộc đính kèm `>= 1` ảnh/video (`return_evidences`); cảnh báo không nhận đổi ý/sai size. | MVP Core |
| `FR-C-11` | C (`P2`) | *(Mở rộng)* Upload thiết kế cá nhân | Khách tự tải ảnh lên phôi áo lúc đặt hàng (`CUSTOMER_UPLOAD_PHASE2`); sau thanh toán đưa `Order` vào `PendingApproval` chờ P3 duyệt (`UC-C09`). | `[PHASE 2]` |
| `FR-F-01` | F (`P3`) | RBAC quản trị & vận hành | Phân quyền `ADMIN`, `REVIEWER`, `OPS` cho `/admin/review`, `/admin/production`, `/admin/shipments`, `/admin/returns`. | MVP Core |
| `FR-F-02` | F (`P3`) | Hàng đợi kiểm duyệt bản quyền | Hiển thị `approvals` trạng thái `Pending` (`DESIGN_VERSION` ở MVP; `ORDER` ở `[PHASE 2]`), xem ảnh gốc qua Signed URL 15 phút (`NFR-02`). | MVP Core |
| `FR-F-03` | F (`P3`) | Approve / Reject & Takedown | Checklist SHTT 5 tiêu chí; Reject bắt buộc `reason_code` + `reason_detail`; ghi `approval_logs` append-only; hỗ trợ hậu kiểm `Notice & Takedown` (`design.takedown` + xử lý `DL-07`). | MVP Core |
| `FR-F-04` | F (`P3`) | Auto-approve đơn mẫu `Published` | Đơn `Payment.Success` chỉ gồm mẫu `Published` được P2/SYSTEM đặt `Order.Approved` (`actor = SYSTEM`) và đẩy thẳng vào `UC-F02` tạo `ProductionOrder`. | MVP Core |
| `FR-F-05` | F (`P3`) | Khởi tạo `ProductionOrder` & Pre-flight | Pre-flight check mẫu còn `Published`, đủ SKU/địa chỉ, chọn xưởng `ACTIVE` theo `priority`; tạo `production_orders` (`Pending`) + `production_items` (Signed URL 24h) trong 1 giao dịch ACID. | MVP Core |
| `FR-F-06` | F (`P3`) | Webhook sang xưởng in | Worker gửi JSON (`TeeCraft Custom Protocol`) kèm `Idempotency-Key`, timeout `15s`; lỗi mạng/5xx auto-retry tối đa `3×5 phút` (đối soát `status_lookup` khi timeout); hết retry/4xx → `FailedFinal` + cảnh báo đỏ. | MVP Core |
| `FR-F-07` | F (`P3`) | Callback tiến độ xưởng & P4 handoff | `POST /api/partner/callback` xác thực HMAC `rawBody`, `X-Timestamp <= 300s`, dedup `X-Event-Id`, State Guard `Acknowledged → InProduction → Packed`; cập nhật P2 qua `OrderProductionStatusPort` và phát `production.order.packed` sang P4. | MVP Core |
| `FR-F-08` | F (`P4`) | Tạo Shipment 3PL & Giao thất bại 3 lần | Nhận `production.order.packed` → tạo `shipments` (`I3PLAdapter`), nhận webhook 3PL (`tracking_history` append-only), đồng bộ `Order.Shipping`/`Completed` qua `IOrderAfterSalesPort`; giao fail 3 lần → `DeliveryFailed` + cảnh báo Ops 48h (G4). | MVP Core |
| `FR-F-09` | F (`P3`) | Xử lý hủy đơn 2 pha (`REVOKE_ORDER`) | `Pending` hủy nội bộ; `Acknowledged` gọi `POST {revoke_path}`: `200 OK` → `Revoked` + báo P2 `Order.Canceled`; `409 ALREADY_PRINTING` → giữ nguyên tiến độ, KHÔNG retry hủy. | MVP Core |
| `FR-F-10` | F (`P4`) | Kiểm duyệt đổi trả & Hoàn tiền | Ops xem bằng chứng Signed URL 15p, gán `fault_party` (`FACTORY`/`CARRIER`/`DESIGNER_TEECRAFT`/`CUSTOMER`), duyệt `REFUND` gọi `IPaymentRefundPort` (P2/VNPay Refund `vnp_RequestId`) xác nhận `Payment.Refunded` → `Order.Refunded`. Hỗ trợ `DL-07`. | MVP Core |
| `FR-F-11` | F (`P3`) | Giám sát Webhook & Xử lý thủ công | Dashboard `/admin/production` & Webhook Monitor xem `webhook_logs`; cho phép OPS Manual Retry hoặc Manual Failover sang xưởng `ACTIVE` mới (có bằng chứng đối soát + audit note). | MVP Core |
| `FR-F-12` | F (`P2`) | Quản trị danh mục, biến thể & báo cáo | Admin bật/tắt `product_variants.is_available`, quản lý tồn kho phôi và xem báo cáo đơn/thanh toán P2 (chặn `CUSTOMER` trả `HTTP 403`). | MVP Core |
| `FR-F-13` | F (`P4`) | Sổ cái Dòng tiền 4 bên, Escrow `T+7`, Đối soát & Payout | Tự động tách dòng tiền 4 bên vào `financial_ledger_entries` (append-only, giữ `DESIGNER_ROYALTY` ở `ON_HOLD` **7 ngày** từ `delivered_at`); chốt kỳ Payout Designer ngày 15 (`designer_payouts`, ngưỡng `200.000đ`) và đối soát Debit Note Xưởng / Claim 3PL (`partner_settlements`). | MVP Core |

### 1.2. Bảng Yêu cầu Phi chức năng (NFR – 17 mã)

| Mã NFR | Nhóm | Chỉ số đo được & Quy chuẩn bắt buộc | Phương pháp kiểm chứng | Chủ sở hữu |
|:---|:---|:---|:---|:---:|
| `NFR-01` | Hiệu năng | Render Mockup Convert `mockup-canvas` `< 3 giây`. | Performance API trên 20 lần đo. | P1 |
| `NFR-02` | Bảo mật file | File High-res & bằng chứng lưu Private Bucket (MinIO/S3, không public); Signed URL hết hạn **15 phút** (Reviewer/Ops) và **24 giờ** (xưởng in, tự gia hạn khi retry). | Truy cập trực tiếp hoặc URL quá hạn trả `HTTP 403`. | P1, P3, P4 |
| `NFR-03` | Tin cậy Webhook | Timeout **15 giây**/request; `Idempotency-Key` cố định; Auto-retry tối đa **3 lần × 5 phút** (tổng 4 lần thử); mục tiêu Uptime **99,9%**. | Tắt Mock Print Factory, xác nhận đủ 3 lần retry & không trùng đơn. | P3 |
| `NFR-04` | Hiệu năng | Track Order xác thực OTP + truy vấn hợp nhất P3/P4 + render Timeline `<= 2 giây`. | Đo `p95 <= 2000ms` trên 50 request liên tiếp. | P4 |
| `NFR-05` | Bảo mật OTP | OTP 6 số CSPRNG, băm `otp_hash`, hiệu lực **5 phút**, sai `>= 5` lần khóa **15 phút** (`Locked`), resend cooldown `60s` (tối đa 3 lần/15p). | Test tự động hết hạn `410`, sai 5 lần trả `423`. | P4 |
| `NFR-06` | Hiệu năng Catalog | Catalog `>= 500` mẫu đạt `TTFB < 1,5 giây`, ảnh WebP + lazy-load, 24 mẫu/trang. | Lighthouse & 20 lần `GET /api/shop` liên tiếp. | P2, P1 |
| `NFR-07` | RBAC & Audit | RBAC 5 vai trò (`CUSTOMER`, `DESIGNER`, `REVIEWER`, `OPS`, `ADMIN`); `design_versions` bất biến; 5 bảng log (`approval_logs`, `production_status_history`, `webhook_logs`, `tracking_history`, `notifications`) **append-only >= 5 năm** bằng PostgreSQL Trigger. | Kiểm tra Trigger chặn `UPDATE`/`DELETE`; test phân quyền `403`. | P1–P4 |
| `NFR-08` | Dữ liệu cá nhân | Tuân thủ NĐ 13/2023 (`consent_nd13_at`), băm mật khẩu `argon2`/`bcrypt`, HTTPS, che PII (`recipient_masked`) trong log/thông báo. | Rà soát log & schema DB không lộ plaintext PII/OTP. | P2, P4 |
| `NFR-09` | Thanh toán & Hoàn tiền | Không lưu dữ liệu thẻ/CVV; xác thực chữ ký HMAC và đối chiếu `amount` trên IPN/Refund; chống trùng `gateway_txn_id` & `refunds.idempotency_key` (`vnp_RequestId`). | Test gửi lặp IPN & lặp lệnh refund → tối đa 1 giao dịch. | P2, P4 |
| `NFR-10` | Mở rộng Strategy | Tách giao tiếp đối tác qua Interface (`IPaymentGateway`, `IPartnerAdapter`, `I3PLAdapter`) cho phép thêm đối tác không sửa code lõi. | Cắm adapter giả lập thứ 2 qua DI/config. | P2, P3, P4 |
| `NFR-11` | Khả dụng UI | Mobile-first cho Gen Z; quy trình tạo mẫu `3 bước`; từ PDP đến thanh toán `<= 3 bước`; tương phản WCAG AA. | Usability test & kiểm tra luồng màn hình. | P1, P2 |
| `NFR-12` | Triển khai | Đóng gói Docker Compose khởi chạy hệ thống + PostgreSQL + Redis + MinIO + Mock Partners bằng 1 lệnh, có script backup DB. | Chạy dựng mới trên máy sạch (`docker compose up`). | Toàn hệ thống |
| `NFR-P3-01` | Bảo mật Callback P3 | `POST /api/partner/callback` kiểm tra `|now - X-Timestamp| <= 300s` và `HMAC-SHA256(secret, X-Timestamp + "." + rawBody)` bằng `timingSafeEqual`. | Sai chữ ký / quá hạn trả `HTTP 401`. | P3 |
| `NFR-P3-02` | Toàn vẹn P3 | `UNIQUE(production_orders.order_id)`, Partial Unique Index `webhook_logs(event_id)` (`INBOUND` trùng trả `200 OK` no-op), State Guard tuyến tính. | Test callback trùng, nhảy bước, muộn sau `Revoked`. | P3 |
| `NFR-P4-01` | Bảo mật Callback 3PL | Xác thực HMAC/Token 3PL và Partial Unique Index `tracking_history(event_id)` (callback trùng trả `200 OK` no-op). | Test webhook 3PL giả sai chữ ký `401` & gửi lặp. | P4 |
| `NFR-P4-02` | Toàn vẹn Hậu mãi | State Guard `Shipment`; ràng buộc hạn **7 ngày** kể từ `delivered_at` cho `ReturnRequest` (trừ `DL-07`); Partial Unique Index `uq_refunds_return_req` khi `return_request_id IS NOT NULL`; kiểm tra `refund_source`. | Test callback nhảy bước, claim ngày thứ 8 (`422`), refund trùng. | P4 |
| `NFR-P4-03` | Toàn vẹn Sổ cái & Escrow `T+7` | `financial_ledger_entries` append-only tuyệt đối (`UPDATE`/`DELETE` cấm bởi Trigger >= 5 năm); khóa không giải ngân `designer_payouts` trước `hold_until` (`delivered_at + 7 ngày`) hoặc khi còn `ReturnRequest` đang mở. | Test Trigger PostgreSQL & chốt Payout trước hạn `T+7`. | P4 |

---

## 2. Ma trận Truy xuất Toàn hệ thống (`BR → FR → NFR → UC → BPMN/Sequence → Bảng DB`)

| BR | FR | NFR | Use Case (`UC-*`) | BPMN & Sequence | Bảng DB liên quan | Phạm vi |
|:---|:---|:---|:---|:---|:---|:---:|
| `BR-001` (400–600 đơn, CR 2–2,5%) | `FR-D-01..05`, `FR-D-07`, `FR-C-01..07`, `FR-F-12` | `NFR-01`, `NFR-06`, `NFR-08`, `NFR-09`, `NFR-11` | `UC-D01..D04`, `UC-C01..C05`, `UC-F07` | `BPMN-1`, `BPMN-2`; `S1`, `S2` | `roles`, `users`, `addresses`, `designer_profiles`, `categories`, `tags`, `design_tags`, `designs`, `design_versions`, `blank_products`, `mockups`, `products`, `product_variants`, `carts`, `cart_items`, `orders`, `order_items`, `payments` | MVP Core |
| `BR-002` (100% mẫu sạch bản quyền) | `FR-D-06`, `FR-F-01..03`, `FR-C-11 [P2]` | `NFR-02`, `NFR-07` | `UC-D02`, `UC-D05`, `UC-F01`, `UC-C09 [PHASE 2]` | `BPMN-1`, `BPMN-2`, `BPMN-3`; `S1`, `S3`, `S4` | `designs`, `design_versions`, `approvals`, `approval_logs` | MVP Core + `[PHASE 2]` (`UC-C09`) |
| `BR-003` (100% đơn tự đẩy xưởng, lỗi `< 2%`) | `FR-F-04..07`, `FR-F-09`, `FR-F-11`, `FR-C-09` | `NFR-02`, `NFR-03`, `NFR-07`, `NFR-10`, `NFR-P3-01`, `NFR-P3-02` | `UC-F02`, `UC-F03`, `UC-F05`, `UC-F08`, `UC-C07` | `BPMN-3`, `BPMN-4`; `S3`, `S4`, `S7` | `orders`, `partners`, `production_orders`, `production_items`, `production_status_history`, `webhook_logs` | MVP Core |
| `BR-004` (Giảm `>= 50%` hỏi tiến độ) | `FR-C-08`, `FR-F-08` | `NFR-04`, `NFR-05`, `NFR-07`, `NFR-08`, `NFR-10`, `NFR-P4-01`, `NFR-P4-02` | `UC-C06`, `UC-F04` | `BPMN-4`; `S5`, `S7` | `production_status_history`, `shipments`, `tracking_history`, `tracking_requests`, `notifications` | MVP Core |
| `BR-005` (Kiểm soát đổi trả, hoàn tiền & dòng tiền 4 bên) | `FR-C-10`, `FR-F-10`, `FR-F-13` | `NFR-02`, `NFR-07`, `NFR-08`, `NFR-09`, `NFR-P4-02`, `NFR-P4-03` | `UC-C08`, `UC-F06`, `UC-F09` | `BPMN-4`; `S6` | `orders`, `order_items`, `payments`, `return_requests`, `return_evidences`, `refunds`, `notifications`, `financial_ledger_entries`, `designer_payouts`, `partner_settlements` | MVP Core (`GHN/GHTK thật` & `REPRINT auto P3`: `[PHASE 2]`) |

---

## 3. Từ điển Trạng thái Thống nhất (Unified Status Dictionary – 14 Đối tượng)

| Đối tượng | Bảng DB | Danh sách Trạng thái Chuẩn (Exact Case) | Chủ sở hữu ghi & Quy tắc chuyển trạng thái |
|:---|:---|:---|:---|
| **Design** | `designs` | `Draft \| Submitted \| UnderReview \| Published \| Rejected \| TakenDown` | **P1 sở hữu ghi.** Chuyển `Published`/`Rejected`/`TakenDown` dựa trên sự kiện kết quả từ P3 `approvals` (chỉ dùng đúng 6 trạng thái chuẩn này). |
| **Order** *(tiền SX & hủy)* | `orders` | `Created \| PendingPayment \| PendingApproval [PHASE 2] \| Approved \| Rejected [PHASE 2] \| Canceled` | **P2 sở hữu bảng `orders`.** MVP auto-approve `Approved` (`actor=SYSTEM`); hủy qua P2 hết hạn hoặc P3 xác nhận `REVOKE_ORDER 200 OK`. |
| **Order** *(sản xuất)* | `orders` | `InProduction \| Packed` | **P3 điều phối cập nhật** thông qua `OrderProductionStatusPort` của P2 dựa trên callback xưởng hợp lệ. |
| **Order** *(hậu mãi)* | `orders` | `Shipping \| Completed \| Refunded` | **P4 điều phối cập nhật** thông qua `IOrderAfterSalesPort` của P2; `Refunded` chỉ ghi sau khi P2 xác nhận `Payment.Refunded`. |
| **Payment** | `payments` | `Pending \| Success \| Failed \| Timeout \| Refunded` | **P2 sở hữu ghi.** `Refunded` thực thi qua `IPaymentGateway.refundTransaction()` khi P4 gọi `IPaymentRefundPort`. |
| **Approval** | `approvals` | `Pending \| Approved \| Rejected` | **P3 sở hữu ghi.** Áp dụng cho `DESIGN_VERSION` (MVP) và `ORDER` (`[PHASE 2] UC-C09`). |
| **ApprovalLog** | `approval_logs` | `SUBMITTED \| APPROVED \| REJECTED \| RESUBMITTED \| TAKEDOWN` | **P3 sở hữu ghi (Append-Only).** Trigger cấm `UPDATE`/`DELETE`. |
| **ProductionOrder** | `production_orders` | `Pending \| Sending \| Acknowledged \| Retrying \| FailedFinal \| InProduction \| Packed \| Revoked` | **P3 sở hữu ghi.** Cấm tuyệt đối `Canceled`, `Submitted`, `Paused`, `Shipped`, `Completed`. |
| **WebhookLog** | `webhook_logs` | `Pending \| Success \| Failed \| PendingRetry` | **P3 sở hữu ghi (Append-Only).** Lưu 1 dòng cho mỗi attempt `OUTBOUND`/`INBOUND`. |
| **Shipment** | `shipments` | `Created \| PickedUp \| InTransit \| Delivered \| DeliveryFailed` | **P4 sở hữu ghi.** `failed_attempts` tối đa `0..3` (G4). |
| **ReturnRequest** | `return_requests` | `Submitted \| UnderReview \| Approved \| Rejected \| RefundPending \| Refunded \| Closed` | **P4 sở hữu ghi.** Hạn `<= 7 ngày` từ `delivered_at` (trừ sự cố bản quyền `DL-07`). |
| **Refund** | `refunds` | `Processing \| Succeeded \| Failed` | **P4 sở hữu ghi.** `UNIQUE(return_request_id)` & `UNIQUE(idempotency_key)`. |
| **TrackingRequest** | `tracking_requests` | `OTPSent \| Verified \| Locked` | **P4 sở hữu ghi.** OTP 5 phút (`otp_hash`), sai `>= 5` lần khóa 15 phút. |
| **FinancialLedgerEntry** | `financial_ledger_entries` | `ON_HOLD \| AVAILABLE \| SETTLED \| CANCELED` | **P4 sở hữu ghi (Append-Only).** Giữ `ON_HOLD` trong `7 ngày` (`delivered_at + 7d`) cho `DESIGNER_ROYALTY`; cấn trừ Debit Note/Clawback bằng bút toán mới. |
| **DesignerPayout** | `designer_payouts` | `Pending \| Processing \| Paid \| RolledOver \| Failed` | **P4 sở hữu ghi.** Chi trả ngày 15 hàng tháng (ngưỡng `200.000đ`); dưới ngưỡng tự động `RolledOver`. |
| **PartnerSettlement** | `partner_settlements` | `Draft \| Reconciling \| Approved \| Settled` | **P4 sở hữu ghi.** Kỳ đối soát công nợ Xưởng in & 3PL (`gross_payable - debit_note_clawback - carrier_claim_recovered`). |

---

## 4. Đặc tả 4 Hợp đồng Giao tiếp Liên Phân hệ (Interface Contracts)

### Hợp đồng 1: P1 ↔ P3 (Tiền kiểm duyệt Bản quyền & Hậu kiểm Takedown)
- **Kênh giao tiếp:** `IModerationGateway` / Domain Events (`approval.requested`, `approval.approved`, `approval.rejected`, `design.takedown`).
- **Payload chuẩn `approval.requested` (P1 → P3):** `{design_id, design_version_id, version_no, file_key, file_hash (SHA-256), dpi (>=300), width_px (>=2400), height_px (>=2400), title, tags, license}`.
- **Xử lý & Bảo mật:** P3 đọc `file_key` qua Signed URL 15 phút (`NFR-02`), ghi `approvals` + `approval_logs`, phát kết quả để P1 cập nhật `designs.status`. Nếu `design.takedown` xảy ra trên mẫu đã có đơn `InProduction`/`Packed` (**DL-07**), P3 lập hồ sơ chuyển P4/P2 hoàn tiền 100%.

### Hợp đồng 2: P1 ↔ P2 (Xuất bản Catalog & Component `mockup-canvas`)
- **Kênh giao tiếp:** Domain Events (`Design.Published`, `design.takedown`) + UI Component `mockup-canvas` (read-only).
- **Payload chuẩn `Design.Published` (P1 → P2):** `{design_id, version_id, mockup_id, blank_product_id, title, base_price, tags, published_at}`.
- **Quy tắc bất biến:** P2 chỉ đồng bộ bản đọc sang `products`/`product_variants`; khi nhận `design.takedown`, P2 đặt `products.status = 'TakenDown'`, ẩn ngay khỏi catalog và chặn checkout nếu còn trong giỏ.

### Hợp đồng 3: P2 ↔ P3 (Đơn hàng, Auto-approve, Đồng bộ SX & Hủy 2 pha `REVOKE_ORDER`)
- **Bàn giao đơn (`Order.Approved` / `[PHASE 2] Order.PendingApproval`):**
  - Payload: `{order_id, order_code, payment_id, decision ("Approved"|"PendingApproval"), approval_actor ("SYSTEM"|"REVIEWER"), shipping_address_ref, shipping_address_snapshot, order_items: [{order_item_id, variant_id, design_version_id, mockup_id, sku_snapshot, size_snapshot, color_snapshot, quantity, item_source, custom_file_key}]}`.
- **Đồng bộ sản xuất (P3 → P2):** P3 gọi **`OrderProductionStatusPort.syncProductionStatus(order_id, 'InProduction'|'Packed')`** ngay sau khi xác thực `POST /api/partner/callback` hợp lệ.
- **Hủy đơn 2 pha `REVOKE_ORDER` (P4/P2 → P3 → P2):**
  - P4 gọi `IOrderRevokePort.revokeOrder(order_id, reason)` sang P3 (`UC-F05`).
  - Nhận `HTTP 200 OK {revoked: true}` từ xưởng → P3 đặt `ProductionOrder.Revoked` và phát `production.order.revoked` → P2 ghi `Order.Canceled` (và hoàn tiền qua `IPaymentRefundPort`).
  - Nhận `HTTP 409 Conflict (ALREADY_PRINTING)` → P3 giữ nguyên trạng thái sản xuất, **TUYỆT ĐỐI KHÔNG retry hủy**, trả `409` về P2/P4.

### Hợp đồng 4: P3 ↔ P4 & P2 (Giao vận, OTP Tracking & Đổi trả–Hoàn tiền)
- **Payload bàn giao `production.order.packed` (P3 → P4):** `{production_order_id, partner_order_id, order_id, order_code, packed_at, items, shipping_address_ref}` (truy xuất địa chỉ từ `orders.shipping_address_ref` / `shipping_address_snapshot` của P2).
- **Truy vấn Timeline OTP (P4 → P3/P2):** P4 đọc `orders.order_code` + đọc chỉ-đọc `production_status_history` hợp nhất với `tracking_history` trong `<= 2 giây`.
- **Cập nhật Hậu mãi & Hoàn tiền (P4 → P2):**
  - P4 gọi **`IOrderAfterSalesPort.syncAfterSalesStatus(order_id, 'Shipping'|'Completed'|'Refunded')`**.
  - P4 gọi **`IPaymentRefundPort.executeRefund({refund_id, return_request_id, refund_source, order_id, payment_id, idempotency_key, refund_type, amount, fault_party})`** (hỗ trợ `return_request_id = NULL` cho `ORDER_CANCEL`/`ORDER_REJECTED`); chỉ ghi `Order.Refunded` & `Payment.Refunded` khi `SUM(refunds.amount WHERE status = 'Succeeded') >= payments.amount` (tránh ép `Order.Refunded` khi hoàn `PARTIAL`), sau đó tự động ghi bút toán hoàn/clawback vào `financial_ledger_entries` (`Escrow T+7`).

---

## 5. Phân chia 38 Bảng CSDL & Thứ tự Migration An toàn Khóa ngoại

1. **Bước 1 — Shared Identity & RBAC (3 bảng, thuộc P2):** `roles`, `users`, `addresses`.
2. **Bước 2 — P1 Designer & Catalog (8 bảng):** `designer_profiles`, `categories`, `tags`, `blank_products`, `designs`, `design_tags`, `design_versions`, `mockups`.
3. **Bước 3 — P2 Storefront, Order, Payment & Mở rộng UX (10 bảng):** `products`, `product_variants`, `carts`, `cart_items`, `orders`, `order_items`, `payments`, `auth_otp_tokens`, `product_reviews`, `wishlists`.
4. **Bước 4 — P3 Moderation & Fulfillment (7 bảng):** `approvals`, `approval_logs`, `partners`, `production_orders`, `production_items`, `production_status_history`, `webhook_logs`.
5. **Bước 5 — P4 Logistics, After-sales & Financial Ledger (10 bảng):** `shipments`, `tracking_history`, `tracking_requests`, `return_requests`, `return_evidences`, `refunds`, `notifications`, `financial_ledger_entries`, `designer_payouts`, `partner_settlements`.

**Tổng cộng:** `3 + 8 + 10 + 7 + 10 = 38 bảng` (**100% UUID PK/FK**, 0 bảng trùng lặp).
