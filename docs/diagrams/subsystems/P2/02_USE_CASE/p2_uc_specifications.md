# ĐẶC TẢ USE CASE — PHÂN HỆ P2 (CUSTOMER STOREFRONT, ORDER & PAYMENT)

**Dự án:** TeeCraft – Nền tảng TMĐT B2C Print-on-Demand (Build từ đầu, Layered Architecture + Modular Monolith)  
**Phân hệ:** P2 – Mua hàng & Thanh toán (`C – Customer Storefront`)  
**Sinh viên phụ trách:** Lê Minh Đức (MSSV: 24520317) | **GVHD:** ThS. Trịnh Trọng Tín  
**Sơ đồ liên quan:** `02_USE_CASE/p2_uc_diagram.drawio` / `p2_uc_diagram.png`

---

## 1. Bảng danh sách Use Case Phân hệ P2

| Mã UC | Tên Use Case | Tác nhân chính & phụ | Quan hệ (`<<include>>` / `<<extend>>`) | Phạm vi | FR / NFR liên quan |
|:---|:---|:---|:---|:---|:---|
| **UC-C01** | Đăng ký, Đăng nhập & Quản lý địa chỉ | Customer | Bắt buộc đồng thuận NĐ 13/2023 | MVP Core | `FR-C-01`, `NFR-07`, `NFR-08` |
| **UC-C02** | Duyệt, lọc & tìm kiếm catalog mẫu áo | Customer, P1 (`Design.Published`) | Ẩn ngay mẫu `TakenDown` | MVP Core | `FR-C-02`, `NFR-06` |
| **UC-C03** | Xem chi tiết sản phẩm & ướm mockup | Customer, P1 (`mockup-canvas`) | `<<include>>` Chọn biến thể (Size/Màu) | MVP Core | `FR-C-03`, `FR-C-04`, `NFR-01`, `NFR-11` |
| **UC-C04** | Quản lý giỏ hàng | Customer | Kiểm tra `is_available` & số lượng 1..99 | MVP Core | `FR-C-04`, `FR-C-05` |
| **UC-C05** | Đặt hàng & Thanh toán online | Customer, Payment Gateway, P1, P3 | `<<include>>` Validate Cart & Process Payment; `<<extend>>` Thanh toán lại (`Failed`) | MVP Core | `FR-C-06`, `FR-C-07`, `NFR-07`, `NFR-09`, `NFR-11` |
| **UC-F07** | Quản trị danh mục, biến thể & thống kê | Admin | Bật/tắt biến thể `product_variants`, chặn `CUSTOMER` (`403`) | MVP Core | `FR-F-12`, `NFR-07` |
| **UC-C09** | *(Mở rộng)* Upload thiết kế cá nhân cấp đơn | Customer, Reviewer (P3) | `<<include>>` `UC-F01` (P3 duyệt cấp đơn `PendingApproval`) | `[PHASE 2]` | `FR-C-11`, `FR-F-02`, `FR-F-03` |

---

## 2. Đặc tả chi tiết Use Case trọng tâm (8 mục chuẩn): `UC-C05`

| Mục | Nội dung đặc tả |
|:---|:---|
| **Use Case ID** | `UC-C05` |
| **Use Case Name** | Đặt hàng & Thanh toán online (Checkout & Payment) |
| **Actors** | **Actor chính:** Customer (đã đăng nhập với role `CUSTOMER`).<br>**Actor phụ:** Payment Gateway (`VNPay` / `MoMo` / `VietQR` sandbox), Phân hệ P1 (`Design.Published` / `TakenDown`), Phân hệ P3 (`OrderProductionStatusPort` / `UC-F02`), Notification Service. |
| **Pre-conditions** | 1. Khách hàng đã đăng nhập thành công (`UC-C01`) và có ít nhất 01 địa chỉ nhận hàng hợp lệ trong `addresses`.<br>2. Giỏ hàng (`carts` / `cart_items`) có ít nhất 01 biến thể hợp lệ (`quantity` từ 1..99).<br>3. Cổng thanh toán sandbox và dịch vụ kiểm tra trạng thái mẫu P1 sẵn sàng hoạt động. |
| **Post-conditions** | **Thành công (MVP Core):**<br>1. Tạo `orders` với `shipping_address_ref`, `shipping_address_snapshot`, `policy_version`, `policy_accepted_at`, `total_amount` do server tính; `order_items` lưu snapshot `design_version_id`, `mockup_id`, `unit_price`, `item_source = 'PUBLISHED_CATALOG'`.<br>2. Ghi `payments.status = 'Success'` (kèm `gateway_txn_id` duy nhất).<br>3. Hệ thống tự động ghi `orders.status = 'Approved'`, `approval_actor = 'SYSTEM'` và phát sự kiện sang P3 tạo `ProductionOrder` (tối đa 01 lần cho mỗi đơn).<br>**Thất bại / Chưa xác định:**<br>1. Nếu `Failed`: `payments.status = 'Failed'`, đơn giữ `PendingPayment` để khách thanh toán lại.<br>2. Nếu `Timeout`: `payments.status = 'Timeout'`, đơn giữ `PendingPayment` chờ đối soát, chặn tạo lần trả trùng trước khi đối soát xong. |
| **Main Flow** | 1. Tại giỏ hàng (`/cart`), khách hàng nhấn **Tiến hành đặt hàng** sang `/checkout`.<br>2. P2 kiểm tra lại toàn bộ `cart_items`: xác minh từng `product_variants.is_available = true`, `products.status = 'Published'` (chưa bị `TakenDown` từ P1/P3) và lấy giá hiện hành từ server.<br>3. Hệ thống hiển thị trang tóm tắt đơn hàng, địa chỉ giao hàng mặc định, phí vận chuyển và ô **bắt buộc tích xác nhận Chính sách đổi trả POD 7 ngày** (`policy_version`).<br>4. Khách hàng xác nhận địa chỉ, tích đồng ý chính sách và chọn phương thức thanh toán (`VNPay` / `MoMo` / `VietQR`) rồi bấm **Thanh toán**.<br>5. Trong giao dịch ACID, P2 tạo `orders` (`status = 'PendingPayment'`, `order_code`, `shipping_address_ref`, `shipping_address_snapshot`), tạo `order_items` và tạo bản ghi `payments` (`status = 'Pending'`, `idempotency_key` duy nhất).<br>6. P2 gọi `IPaymentGateway.createPayment()` tạo URL/QR chuyển hướng khách sang cổng thanh toán.<br>7. Khách hàng xác nhận giao dịch trên cổng thanh toán; cổng chuyển khách về Return URL (chỉ dùng hiển thị) và gửi **IPN Callback** bất đồng bộ về `POST /api/payments/ipn`.<br>8. `PaymentService` xác thực chữ ký HMAC, kiểm tra khớp `order_id`, `amount` và kiểm tra tính duy nhất của `gateway_txn_id` (`NFR-09`).<br>9. Giao dịch hợp lệ & thành công: P2 cập nhật `payments.status = 'Success'`, `paid_at = NOW()`. Do mọi item đều là mẫu `Published` (MVP Core), P2 tự động chuyển `orders.status = 'Approved'`, ghi `approval_actor = 'SYSTEM'` và phát sự kiện `Order.Approved` sang P3 (`UC-F02`).<br>10. Màn hình kết quả hiển thị mã đơn `order_code` và hướng dẫn theo dõi tiến độ (`UC-C06`). |
| **Alternate Flow** | • **AF1 – Khách sửa giỏ hoặc đổi địa chỉ trước khi tạo đơn:** Tại bước 3, khách quay lại `/cart` điều chỉnh số lượng hoặc thêm/chọn địa chỉ khác trong `addresses` trước khi bấm Thanh toán.<br>• **AF2 – Thanh toán lại sau `Failed` (`<<extend>>`):** Khi IPN hoặc đối soát xác nhận giao dịch `Failed`, khách bấm **Thanh toán lại** trên cùng `order_id` (đơn vẫn ở `PendingPayment`); P2 sinh bản ghi `payments` mới (`Pending`) với `idempotency_key` mới.<br>• **AF3 – `[PHASE 2]` Đơn có artwork khách tự tải (`UC-C09`):** Nếu có ít nhất 1 `order_item` mang `item_source = 'CUSTOMER_UPLOAD_PHASE2'`, sau bước 9 P2 đặt `orders.status = 'PendingApproval'` và gửi `file_key` sang P3 (`approvals.target_type = 'ORDER'`). Nếu P3 duyệt → P2 ghi `Approved` và chuyển sản xuất; nếu P3 từ chối → P2 ghi `Rejected` và phối hợp hoàn tiền. |
| **Exception Flow** | • **EF1 – Mẫu bị `TakenDown` hoặc biến thể ngừng bán giữa lúc checkout:** Tại bước 2 hoặc 5, phát hiện item không còn `Published` hoặc `is_available = false` → từ chối tạo đơn, báo rõ dòng sản phẩm cần xóa/cập nhật khỏi giỏ.<br>• **EF2 – Thiếu đồng thuận chính sách đổi trả hoặc giỏ rỗng:** Chặn nút Thanh toán / trả `HTTP 422`, yêu cầu tích xác nhận.<br>• **EF3 – Giao dịch `Timeout` / chưa rõ kết quả:** Đặt `payments.status = 'Timeout'`, giữ `orders.status = 'PendingPayment'`, chặn bấm tạo giao dịch mới cho tới khi job đối soát (`queryTransaction`) nhận kết quả cuối từ cổng hoặc hết hạn phiên thanh toán (`PendingPayment → Canceled`).<br>• **EF4 – IPN sai chữ ký HMAC hoặc lệch số tiền:** Từ chối cập nhật `payments`/`orders`, ghi log cảnh báo bảo mật và trả mã lỗi chuẩn cho cổng.<br>• **EF5 – IPN gửi lặp cùng `gateway_txn_id` (`NFR-09`):** Phát hiện `gateway_txn_id` đã ở trạng thái `Success` → trả `HTTP 200 OK` (idempotent no-op), tuyệt đối không phát trùng sự kiện tạo `ProductionOrder` sang P3. |
| **NFR liên quan** | `NFR-06` (Catalog `< 1,5s`), `NFR-07` (Audit `actor = SYSTEM`), `NFR-08` (NĐ 13/2023), `NFR-09` (HMAC & Idempotent IPN, không lưu thẻ), `NFR-11` (`<= 3` bước checkout, WCAG AA). |

---

## 3. Tóm tắt các Use Case còn lại của Phân hệ P2

| Mã UC | Tóm tắt luồng chính | Ngoại lệ chính |
|:---|:---|:---|
| **UC-C01** | Khách đăng ký tài khoản (email/SĐT, băm `argon2`/`bcrypt`, bắt buộc tick đồng thuận NĐ 13/2023 → `consent_nd13_at`), đăng nhập nhận token phiên và quản lý sổ địa chỉ (`addresses`). | Email đã tồn tại (`409`); thiếu đồng thuận NĐ 13 (`422`); sai mật khẩu; truy cập chéo đơn của user khác (`403`). |
| **UC-C02** | Khách truy cập `/shop`, duyệt catalog ~500 mẫu `Published` (24 mẫu/trang, WebP + lazy-load), lọc theo danh mục, giá, màu, phôi và từ khóa. | Mẫu vừa nhận `design.takedown` từ P1/P3 bị loại ngay khỏi kết quả tìm kiếm. |
| **UC-C03** | Tại PDP, khách xem mockup qua component `mockup-canvas` (read-only từ P1), xem bảng size theo phôi, đọc tóm tắt đổi trả 7 ngày, chọn size/màu (`UC-C04` thêm giỏ). | Tổ hợp `(product_id, size, color)` có `is_available = false` bị khóa nút thêm giỏ. |
| **UC-C04** | Khách xem/cập nhật số lượng (`1..99`) hoặc xóa dòng trong `cart_items`, xem tạm tính theo giá hiện hành từ `products` + `product_variants`. | Số lượng ngoài khoảng `1..99` (`400`); biến thể vừa bị tắt bán được đánh dấu cảnh báo trước khi checkout. |
| **UC-F07** | Admin đăng nhập với role `ADMIN`, bật/tắt trạng thái `is_available` hoặc cập nhật tồn kho của `product_variants`, xem báo cáo tổng hợp đơn & thanh toán P2. | Tài khoản `CUSTOMER` truy cập route `/api/admin/*` nhận `HTTP 403 Forbidden`. |
| **UC-C09 `[PHASE 2]`** | *(Mở rộng)* Khách tải ảnh cá nhân lên phôi áo tại PDP/Checkout (`CUSTOMER_UPLOAD_PHASE2`); sau thanh toán đơn vào `Order.PendingApproval` chờ Reviewer P3 duyệt. | Reviewer P3 từ chối → P2 ghi `Order.Rejected` và kích hoạt hoàn tiền qua `IPaymentRefundPort`. |
