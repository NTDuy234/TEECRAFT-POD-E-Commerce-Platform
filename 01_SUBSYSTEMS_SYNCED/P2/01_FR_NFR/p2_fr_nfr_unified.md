# ĐẶC TẢ YÊU CẦU CHỨC NĂNG & PHI CHỨC NĂNG — PHÂN HỆ P2 (STOREFRONT, ORDER & PAYMENT)

**Dự án:** TeeCraft – Nền tảng TMĐT B2C Print-on-Demand (Build từ đầu, Layered Architecture + Modular Monolith)  
**Phân hệ:** P2 – Mua hàng & Thanh toán (`C – Customer Storefront` + `Identity / RBAC` dùng chung)  
**Sinh viên phụ trách:** Lê Minh Đức (MSSV: 24520317) | **Nhóm 3** | **GVHD:** ThS. Trịnh Trọng Tín  
**Tham chiếu chuẩn hóa:** Biên bản chốt điểm chung `18/11/2026` (Mục A1–A6, D4), Outline Báo cáo bản Build, `P1_DELIVERABLES/`, `P3_DELIVERABLES/` và `P4`.

---

## 1. Phạm vi MVP Core, `[PHASE 2]` & Ranh giới sở hữu 10 bảng P2

- **Luồng MVP Core P2:** Khách hàng đăng ký/đăng nhập (RBAC dùng chung + đồng thuận NĐ 13/2023) → Duyệt/lọc/tìm kiếm catalog ~500 mẫu `Published` từ P1 → Xem chi tiết, chọn size/màu biến thể & ướm thử qua component `mockup-canvas` (read-only từ P1) → Quản lý giỏ hàng (`cart_items`) → Checkout (chốt snapshot địa chỉ `shipping_address_ref` + `shipping_address_snapshot`, giá bán và bắt buộc xác nhận chính sách đổi trả 7 ngày) → Thanh toán sandbox (`VNPay` / `MoMo` / `VietQR`, xác thực IPN HMAC & idempotent) → Tự động duyệt đơn (`Order.Approved`, `actor = SYSTEM`) và bàn giao sang P3 (`UC-F02`).
- **Ngoài phạm vi MVP (`[PHASE 2]`):** Chức năng khách hàng tự upload artwork cá nhân ở cấp đơn hàng (`FR-C-11` / `UC-C09`, đưa `Order` vào `PendingApproval` chờ Reviewer P3 xét duyệt).
- **Mục tiêu KPI gắn với P2:** Đạt **400–600 đơn hàng trong 3 tháng đầu** (giả định kinh doanh của đồ án), tỷ lệ chuyển đổi (CR) **2,0–2,5%**, thời gian phản hồi catalog ~500 mẫu (`TTFB < 1,5 giây`).
- **Quyền sở hữu dữ liệu (Đúng 10 bảng trong tổng 35 bảng toàn hệ thống):**
  - Nhóm Identity dùng chung (3 bảng): `roles`, `users`, `addresses`.
  - Nhóm Catalog Read & Storefront/Order/Payment (7 bảng): `products`, `product_variants`, `carts`, `cart_items`, `orders`, `order_items`, `payments`.
  - *(Lưu ý kỹ thuật: Bảng `order_events` trong demo SQLite là mẫu thiết kế Outbox kỹ thuật của prototype, không nằm trong 35 bảng nghiệp vụ chuẩn hóa).*
- **Từ điển trạng thái thuộc quyền ghi P2:**
  - `Order` (trước duyệt & hủy): `Created`, `PendingPayment`, `PendingApproval` (`[PHASE 2]`), `Approved`, `Rejected` (`[PHASE 2]`), `Canceled`. *(Lưu ý: `InProduction`, `Packed` do P3 cập nhật qua `OrderProductionStatusPort`; `Shipping`, `Completed`, `Refunded` do P4 cập nhật qua `IOrderAfterSalesPort` sau khi P2 xác nhận `Payment.Refunded`).*
  - `Payment`: `Pending`, `Success`, `Failed`, `Timeout`, `Refunded`.

---

## 2. Hợp đồng giao tiếp liên phân hệ của P2

1. **P1 → P2 (`Design.Published` & `design.takedown`):**
   - P2 chỉ tiêu thụ mẫu có `Design.status = Published` (`design_id`, `version_id`, `mockup_id`, `blank_product_id`, `title`, `base_price`, `tags`, `published_at`) vào bảng `products` & `product_variants`, và nhúng `mockup-canvas` ở chế độ read-only.
   - Khi nhận `design.takedown` (`TakenDown`) từ P1/P3, P2 ẩn ngay mẫu khỏi storefront và chặn checkout nếu còn nằm trong giỏ cũ; P2 không sửa trực tiếp 8 bảng của P1.
2. **P2 ↔ P3 (`Order.Approved`, `OrderProductionStatusPort`, `REVOKE_ORDER`):**
   - **MVP Core:** Khi `Payment.Success` và toàn bộ `order_items` có `item_source = 'PUBLISHED_CATALOG'`, P2 tự ghi `Order.Approved` (`approval_actor = 'SYSTEM'`) và phát sự kiện kèm `order_id`, `order_code`, `payment_id`, `order_items` (`variant_id`, `design_version_id`, `mockup_id`, `qty`), `shipping_address_ref`, `shipping_address_snapshot` cho P3 tạo `ProductionOrder`.
   - **`[PHASE 2]` (`UC-C09`):** Nếu có item `CUSTOMER_UPLOAD_PHASE2`, P2 ghi `Order.PendingApproval` và gửi `file_key` cho P3 duyệt cấp đơn (`approvals.target_type = 'ORDER'`); P3 trả quyết định để P2 ghi `Order.Approved` hoặc `Order.Rejected`.
   - **Đồng bộ sản xuất:** P3 gọi `OrderProductionStatusPort` của P2 để cập nhật `Order.status = InProduction | Packed`.
   - **Hủy đơn 2 pha (`REVOKE_ORDER`):** Khi P3 xác nhận xưởng trả `HTTP 200 OK {revoked: true}` (`production.order.revoked`), P2 ghi `Order.Canceled`; nếu xưởng trả `HTTP 409 Conflict (ALREADY_PRINTING)`, P2 giữ nguyên trạng thái đơn và không retry hủy.
3. **P4 ↔ P2 (`IOrderAfterSalesPort` & `IPaymentRefundPort`):**
   - P4 đọc `orders.order_code` (cho OTP Track `UC-C06`) và `orders.shipping_address_ref` (từ `production.order.packed`).
   - P4 gọi `IOrderAfterSalesPort` để cập nhật `Order.Shipping` / `Order.Completed` (mở cửa sổ đổi trả 7 ngày) và gọi `IPaymentRefundPort` để P2 thực thi hoàn tiền (`Payment.Refunded`) trước khi ghi `Order.Refunded`.

---

## 3. Yêu cầu chức năng Phân hệ P2 (Mục 2.2)

| Mã FR | Tên yêu cầu | Mô tả chi tiết & Tiêu chí chấp nhận | Phạm vi |
|:---|:---|:---|:---|
| `FR-C-01` | Tài khoản, RBAC & Địa chỉ | Đăng ký (email/SĐT, băm mật khẩu argon2/bcrypt, checkbox đồng thuận dữ liệu NĐ 13/2023), đăng nhập, quên mật khẩu, quản lý sổ địa chỉ giao hàng (`addresses`), phân quyền RBAC 5 vai trò (`CUSTOMER`, `DESIGNER`, `REVIEWER`, `OPS`, `ADMIN`). | MVP Core |
| `FR-C-02` | Duyệt, lọc & tìm kiếm catalog | Hiển thị catalog ~500 mẫu `Published`, phân trang 24 mẫu/trang; lọc theo danh mục, màu sắc, giá, phôi áo và từ khóa; mẫu `TakenDown` bị ẩn ngay lập tức. | MVP Core |
| `FR-C-03` | Chi tiết sản phẩm & bảng size | Hiển thị mockup đa góc (mặt trước/sau qua `mockup-canvas` read-only), mô tả chất liệu phôi, bảng thông số size và tóm tắt chính sách đổi trả 7 ngày. | MVP Core |
| `FR-C-04` | Chọn biến thể & ướm mockup | Chọn size, màu áo, mặt in; mockup cập nhật theo màu phôi đã chọn; kiểm tra tồn kho/trạng thái `is_available` của biến thể trước khi thêm giỏ. | MVP Core |
| `FR-C-05` | Quản lý giỏ hàng | Thêm/cập nhật số lượng (1..99)/xóa dòng giỏ hàng (`cart_items`); tính tạm tính & phí giao hàng dự kiến; đồng bộ giỏ theo tài khoản đăng nhập. | MVP Core |
| `FR-C-06` | Checkout & Snapshot đơn hàng | Kiểm tra lại toàn giỏ (biến thể `is_available = true`, thiết kế còn `Published`), chọn địa chỉ, chốt `shipping_address_ref` + `shipping_address_snapshot` và giá snapshot; bắt buộc tích đồng ý chính sách đổi trả POD trước khi đặt. | MVP Core |
| `FR-C-07` | Thanh toán online & IPN idempotent | Tích hợp cổng thanh toán sandbox (`VNPay` / `MoMo` / `VietQR`) qua `IPaymentGateway` (Strategy Pattern). Tách Return URL (chỉ hiển thị) và IPN (xác thực HMAC, khớp số tiền, chống trùng `gateway_txn_id`). Xử lý `Success` (auto-approve `actor=SYSTEM`), `Failed` (cho phép thanh toán lại trên cùng đơn với `Payment` mới), `Timeout` (giữ `PendingPayment` để đối soát). | MVP Core |
| `FR-C-11` | *(Mở rộng)* Upload thiết kế cá nhân | Cho phép khách hàng tự tải ảnh cá nhân lên phôi áo khi đặt hàng; đơn đi qua trạng thái `Order.PendingApproval` để Reviewer P3 kiểm duyệt (`UC-C09`) trước khi tạo `ProductionOrder`. | `[PHASE 2]` |
| `FR-F-12` | Quản trị danh mục, biến thể & báo cáo | Admin quản lý bật/tắt biến thể (`product_variants.is_available`), tồn kho phôi, đồng bộ sản phẩm hiển thị và xem thống kê đơn/doanh thu P2 (chặn `CUSTOMER` bằng `HTTP 403`). | MVP Core |

---

## 4. Yêu cầu phi chức năng Phân hệ P2 (Mục 2.3)

| Mã NFR | Nhóm & Tên | Yêu cầu đo được & Cách kiểm chứng |
|:---|:---|:---|
| `NFR-06` | Hiệu năng Catalog | Catalog `>= 500` mẫu đạt `TTFB < 1,5 giây`, ảnh thumbnail định dạng WebP + lazy-load, phân trang 24 mẫu/trang. Kiểm chứng: Lighthouse & đo 20 lần GET liên tiếp. |
| `NFR-07` | Phân quyền RBAC & Audit | Kiểm soát phân quyền RBAC trên API (`/api/admin/*` trả `HTTP 403` với `CUSTOMER`); lưu vết `approval_actor = SYSTEM` cho mọi đơn auto-approve. |
| `NFR-08` | Bảo vệ dữ liệu cá nhân (NĐ 13/2023) | Mật khẩu băm bằng `argon2`/`bcrypt`; bắt buộc ghi nhận `consent_nd13_at` khi đăng ký; truyền qua HTTPS, che PII trong log hệ thống. |
| `NFR-09` | Bảo mật & Idempotency Thanh toán | Không lưu số thẻ/CVV; xác thực chữ ký HMAC và đối chiếu `amount` trên IPN; gửi lặp 2 lần cùng `gateway_txn_id` chỉ tạo đúng 1 lần `Payment.Success` và 1 lần bàn giao P3. |
| `NFR-11` | Khả dụng UI (Usability) | Thiết kế mobile-first cho Gen Z (18–28 tuổi); hoàn tất mua hàng `<= 3` bước từ chọn mẫu đến thanh toán; hiển thị rõ chính sách đổi trả trước nút thanh toán; đạt tương phản WCAG AA. |

---

## 5. Benchmark thực tế & Khảo sát nhu cầu (Mục 2.1)

### 5.1. Benchmark đối chiếu 3 nguồn thực tế (ngày truy cập: `02/12/2026`)
| Nguồn & Mức quan sát | Quy trình quan sát (5–7 bước) | Ngoại lệ / Quyết định xử lý | Áp dụng cho TeeCraft P2 |
|:---|:---|:---|:---|
| **Threadless Artist Shop** (Mức 2 – Giao diện online) | Mở trang mẫu → xem mockup trên áo → chọn phom/màu → chọn size `M` → kiểm tra trạng thái còn bán → thêm giỏ. | Chặn thêm giỏ khi tổ hợp phom/màu/size ngừng bán; hiển thị bảng size theo phôi. | Áp dụng cho `UC-C03` & `FR-C-04`: `product_variants` ràng buộc `UNIQUE(product_id, size, color)` và cờ `is_available`. |
| **Redbubble Storefront** (Mức 1 & 2) | Duyệt catalog lọc theo chủ đề → trang chi tiết → xem hướng dẫn size theo dòng áo → giỏ hàng → checkout. | Tách rõ mockup xem trước với thông số size theo phôi; công khai chính sách đổi trả. | Hiển thị `Size Guide` theo `blank_products` và checkbox chính sách đổi trả 7 ngày tại `FR-C-06`. |
| **VNPay Sandbox & Đặc tả PAY** (Mức 2) | Tạo giao dịch → chọn ngân hàng/phương thức → Redirect → Return URL + IPN callback bất đồng bộ. | Tách Return URL (chỉ hiển thị) khỏi IPN server-to-server; kiểm chữ ký, mã đơn, số tiền, chống IPN lặp. | Thiết kế chuẩn `Sequence S2` (`UC-C05`), phân tách `Failed` (thử lại) và `Timeout` (chờ đối soát). |

### 5.2. Khảo sát nhu cầu Gen Z (18–28 tuổi)
- Bộ công cụ khảo sát đã hoàn thiện tại `P2_MinhDuc_KhaoSat.xlsx` gồm **10 câu hỏi** (tần suất mua áo POD, tiêu chí chọn mẫu, nỗi lo khi mua online, kỳ vọng hiển thị mockup, thời gian giao hàng, chấp nhận chính sách đổi trả và hành vi khi thanh toán timeout) kèm cấu trúc bảng tổng hợp 4 biểu đồ.
- **Trạng thái trung thực:** Hiện chưa thu thập đủ `>= 30` phiếu phản hồi thực địa nên chưa suy diễn số liệu tỷ lệ; việc thu thập và điền số liệu thực tế được ghi nhận rõ trong kế hoạch hoàn thiện báo cáo nhóm.

---

## 6. Ma trận truy xuất P2 (`BR → FR → NFR → UC → Test Case`)

| Mã BR | Mục tiêu | Mã FR | Mã NFR | Use Case | Test Case (đã kiểm thử / mục tiêu) |
|:---|:---|:---|:---|:---|:---|
| `BR-001` | 400–600 đơn / 3 tháng đầu; CR 2,0–2,5% | `FR-C-01..07`, `FR-F-12` | `NFR-06`, `NFR-08`, `NFR-11` | `UC-C01..C05`, `UC-F07` | `TC-P2-01..08` (Catalog, Giỏ, Checkout, Snapshot, RBAC) |
| `BR-002` | Không bán mẫu vi phạm / `TakenDown` | `FR-C-02`, `FR-C-06`, `FR-C-11 [PHASE 2]` | `NFR-07` | `UC-C05`, `UC-C09 [PHASE 2]` | `TC-P2-09..11` (Chặn mẫu `TakenDown`, nhánh `PendingApproval [PHASE 2]`) |
| `BR-003` | Auto-approve & Thanh toán an toàn 1 lần | `FR-C-07` | `NFR-09` | `UC-C05` | `TC-P2-12..14` (IPN HMAC, IPN lặp, `Failed` retry, `Timeout` hold) |
