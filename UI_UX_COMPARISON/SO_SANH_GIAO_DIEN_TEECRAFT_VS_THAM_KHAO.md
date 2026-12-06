# SO SÁNH TRỰC QUAN GIAO DIỆN TEECRAFT VỚI 3 NGUỒN THAM CHIẾU (TEEFURY · PRINTIFY · SHOPEE)

- **Ngày chụp đối chiếu:** `06/12/2026` (Viewport Desktop `1440 × 900`, chạy trực tiếp từ ứng dụng TeeCraft `http://localhost:5173/` và truy cập công khai `teefury.com`, `printify.com/product-creator/`).
- **Mục tiêu:** Chứng minh từng màn hình của **4 vai trò** trên TeeCraft (`Khách hàng`, `Nhà thiết kế`, `Quản trị viên`, `Xưởng in đối tác`) đều có cơ sở tham chiếu UI/UX cụ thể, đồng nhất ngôn ngữ thiết kế và tối ưu thuần Việt cho nghiệp vụ POD.

---

## 1. Trụ cột 1 — TeeFury: Cửa hàng, Trang sản phẩm & Thanh toán (Khách hàng)

### Ảnh chụp thực tế TeeFury vs Trang chủ & Cửa hàng TeeCraft

| Giao diện tham khảo: TeeFury (`https://teefury.com/`) | Giao diện thực tế: TeeCraft (`Trang chủ`) |
| :---: | :---: |
| ![TeeFury Home](screenshots/ref_teefury_home.png) | ![TeeCraft Home](screenshots/teecraft_01_home.png) |

| Chi tiết sản phẩm TeeCraft (`PDP`) | Thanh toán TeeCraft (`Checkout` sau khi tinh gọn) |
| :---: | :---: |
| ![TeeCraft PDP](screenshots/teecraft_02_pdp.png) | ![TeeCraft Checkout](screenshots/teecraft_03_checkout.png) |

### Điểm đã học hỏi & tùy biến từ TeeFury

| Thành phần UI/UX | Học hỏi trực tiếp từ TeeFury | Tùy biến cho nghiệp vụ POD TeeCraft |
| :--- | :--- | :--- |
| **Header & Bảng màu** | Thanh Header Teal `#00B9BD` cố định, logo tối giản bên trái, menu chữ trắng ở giữa, cụm icon tròn nền trắng (`Tìm kiếm`, `Đơn hàng`, `Tài khoản`, `Giỏ hàng`) bên phải; kết hợp nút CTA tím `#5534EB`. | Giữ đúng hệ màu & bo pill, điều hướng thuần Việt gồm 4 mục (`Trang chủ`, `Sản phẩm`, `Tra cứu đơn`, `Đổi trả`). |
| **Ghi nhận Tác giả & Thẻ áo** | Thẻ mẫu tôn vinh tác giả (`BY TOBEFONSECA`), chấm/ô chọn màu ngay dưới ảnh, không nhồi thông số kỹ thuật. | Hiển thị `bởi Linh Nguyễn` màu Teal ngay dưới ảnh và trong buy-box, khẳng định mô hình sàn chia hoa hồng cho nghệ sĩ Việt. |
| **Chi tiết sản phẩm (PDP)** | Bố cục 2 cột (gallery ảnh lớn + thumbnail bên trái; giá sale/gốc, chọn kiểu áo, màu sắc, size `S–3XL` và nút thêm giỏ lớn bên phải). | Bổ sung chuyển đổi `Mặt trước / Mặt sau`, liên kết `Mở bảng kích thước`, khung **Chính sách đổi trả POD 7 ngày** và teaser `[Sắp ra mắt]` cho tính năng tự tải ảnh cá nhân. |
| **Thanh toán (Checkout)** | Phễu 2 cột gọn nhẹ, tập trung vào xác nhận đơn và nút thanh toán duy nhất. | Loại bỏ hoàn toàn chữ `Sandbox` và hộp giả lập `Timeout`, chỉ giữ `VNPay`, `MoMo`, `VietQR` kèm hộp kiểm bắt buộc đồng ý chính sách POD 7 ngày trước khi mở khóa nút thanh toán. |

---

## 2. Trụ cột 2 — Printify: Cổng Nhà thiết kế, Duyệt SHTT & Cổng Xưởng in

### Ảnh chụp thực tế Printify Product Creator vs Mockup 2D, Kiểm duyệt & Xưởng in TeeCraft

| Giao diện tham khảo: Printify Product Creator (`printify.com`) | Nhà thiết kế: Dựng Mockup 2D (`Bước 2`) |
| :---: | :---: |
| ![Printify Product Creator](screenshots/ref_printify.png) | ![TeeCraft Designer Mockup](screenshots/teecraft_06_designer_mockup.png) |

| Quản trị: Thẩm định SHTT (đã tối ưu) | Xưởng in đối tác: Hàng đợi sản xuất |
| :---: | :---: |
| ![TeeCraft Admin Moderation](screenshots/teecraft_07_admin_moderation.png) | ![TeeCraft Factory Portal](screenshots/teecraft_11_factory.png) |

### Điểm đã học hỏi & tùy biến từ Printify

| Phân hệ / Màn hình | Học hỏi trực tiếp từ Printify | Tùy biến cho nghiệp vụ POD TeeCraft |
| :--- | :--- | :--- |
| **Dựng Mockup 2D (`Designer`)** | Cấu trúc trình dựng 3 vùng như `Product Creator`: công cụ căn chỉnh, phôi sản phẩm đặt ở trung tâm có **khung vùng in nét đứt**, nút chuyển `Front / Back` (`Mặt trước / Mặt sau`), ô chọn màu phôi & thanh chỉnh vị trí/tỉ lệ/góc xoay bên phải. | Thêm nút `Căn giữa vùng in` và gắn trực tiếp vào quy trình `Upload Wizard 3 bước` (kiểm tra `300 DPI` ở Bước 1 trước khi cho dựng Mockup ở Bước 2). |
| **Duyệt thiết kế SHTT (`Admin`)** | Tách rõ kiểm tra chất lượng file in với phần đánh giá nội dung/bản quyền trước khi cho xuất bản. | Tối ưu khối thẩm định thành **2 kiểm tra kỹ thuật tự động đạt chuẩn** (`≥ 300 DPI`, `vùng in 35 × 45 cm`) + **3 tiêu chí SHTT cốt lõi** có nút **`Đạt cả 3`** và nút **`Báo vi phạm`** gắn thẳng vào modal từ chối theo từng mã lỗi. |
| **Cổng Xưởng in (`Factory`)** | Giao diện `Print Provider` tập trung vào hàng đợi in, nút tải tệp in gốc và chuyển trạng thái từng công đoạn một chiều. | Hiển thị `Tải tệp in (24h)`, nút hành động rõ theo bước (`Xác nhận nhận đơn` → `Chuyển sang Đang in` → `Hoàn tất đóng gói`), tách riêng tab `Yêu cầu hủy & In lại` và `Đối soát thu nhập`. |

---

## 3. Trụ cột 3 — Shopee (Buyer & Seller Centre): Đơn hàng, Đổi trả 5 giai đoạn & Dòng tiền

> *Ghi chú đối chiếu:* Hai màn hình nguồn nội bộ đăng nhập của Shopee (`Đơn mua`, `Kênh Người Bán — Quản lý đơn & Tài chính Tôi`) được đối chiếu theo đúng chuẩn kiến trúc UI/UX đã khóa tại `TEECRAFT_UI_UX_BENCHMARK_MATRIX.md` (không truy cập tài khoản cá nhân khi chụp).

| Khách hàng: `Đơn hàng của tôi` (Tab ngang Shopee Buyer) | Khách hàng: `Đổi/Trả 5 giai đoạn` |
| :---: | :---: |
| ![TeeCraft My Orders](screenshots/teecraft_04_my_orders.png) | ![TeeCraft Returns](screenshots/teecraft_05_returns.png) |

| Quản trị: `Quản lý đơn hàng` (Tab ngang Seller Centre) | Quản trị: `Xét duyệt Đổi trả` (4 bên chịu lỗi) |
| :---: | :---: |
| ![TeeCraft Admin Orders](screenshots/teecraft_08_admin_orders.png) | ![TeeCraft Admin Returns](screenshots/teecraft_09_admin_returns.png) |

| Quản trị: `Tài chính & Đối soát` (Mô hình Tạm giữ vs Sẵn sàng chi trả + Chia 4 bên) |
| :---: |
| ![TeeCraft Admin Finance](screenshots/teecraft_10_admin_finance.png) |

### Điểm đã học hỏi & tùy biến từ Shopee

| Màn hình TeeCraft | Chuẩn Shopee áp dụng | Tùy biến cho nghiệp vụ POD TeeCraft |
| :--- | :--- | :--- |
| **Đơn hàng của tôi (Khách hàng)** | Thanh tab ngang phân loại theo vòng đời đơn kèm số đếm (`Tất cả | Chờ thanh toán | Đang in ấn | Đang giao | Hoàn tất | Đã hủy`). | Gắn thêm thanh tiến độ 5 mốc trên từng thẻ đơn, nút `Tra cứu Timeline OTP` và nút `Yêu cầu hủy đơn` (tự chặn nếu xưởng đã đưa lên chuyền in). |
| **Đổi/Trả & Hoàn tiền (Khách hàng)** | Thanh tiến trình **5 giai đoạn trực quan** ngay trên từng hồ sơ giúp khách biết phiếu đang ở bước nào mà không cần hỏi CSKH. | Giới hạn phạm vi POD 7 ngày, tách luồng `+ Tạo yêu cầu đổi/trả mới` 3 bước và gắn nhãn `Hoàn tiền` / `In lại`. |
| **Quản lý đơn & Xét duyệt Đổi trả (Admin)** | Hàng tab trạng thái ngang của **Shopee Seller Centre** giúp lọc nhanh tồn đọng; màn hình xét duyệt đặt ảnh bằng chứng đối diện thông tin đơn. | Bắt buộc Admin chọn **1 trong 4 thẻ Bên chịu trách nhiệm** (`Lỗi Xưởng in`, `Lỗi Giao vận`, `Lỗi Bản quyền`, `Phía Khách hàng`) để tự động cấn trừ công nợ tương ứng khi phê duyệt. |
| **Tài chính & Đối soát (Admin)** | Hai thẻ bấm trực tiếp theo mô hình **Shopee My Income**: `Đang tạm giữ (Đối soát 7 ngày)` bên trái vs `Sẵn sàng chi trả` bên phải để lọc sổ cái. | Bổ sung **biểu đồ thanh ngang chia 4 bên** trên đơn mẫu `280.000đ` (`Xưởng in 50% · Sàn 23% · Thiết kế 16% · Giao vận 11%`), lộ trình 4 bước chi trả ngày 15 (từ `200.000đ`) và bảng tác động 4 sự cố. |

---

## 4. Ghi nhận kiểm tra trực quan từ ảnh chụp (Minh bạch sau khi rà ảnh)

Qua kiểm tra trực tiếp 11 ảnh chụp ứng dụng `http://localhost:5173/`, các luồng chính đều gọn và thuần Việt; đồng thời phát hiện **3 lỗi trình bày CSS nhỏ** nên xử lý ở lượt tinh chỉnh tiếp theo:
1. **Trang Chi tiết sản phẩm (`teecraft_02_pdp.png`):** Nhãn nổi `Xem trước 2D...` ở góc dưới trái khung ảnh áo đang bị bóp hẹp theo chiều ngang.
2. **Kênh Nhà thiết kế — Bước 2 (`teecraft_06_designer_mockup.png`):** Các nút chọn màu phôi áo (`Đen Classic`, `Xanh Navy`, `Trắng Tinh`...) ở cột phải đang bị chồng chữ lên nhau khi xếp hàng ngang hẹp.
3. **Bảng Đơn hàng Quản trị & Hàng đợi Xưởng (`teecraft_08_admin_orders.png`, `teecraft_11_factory.png`):** Cột đầu tiên (`Mã đơn` / `Mã lệnh` và tên mẫu in chữ đậm) đang bị màu chữ quá nhạt trên nền trắng.
