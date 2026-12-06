# KẾ HOẠCH CHI TIẾT HOÀN THIỆN FIGMA — DỰ ÁN TEECRAFT (P1–P4 & XƯỞNG IN)

- **Ngày rà soát & đồng bộ:** `06/12/2026`
- **File Figma Make mới nhất đã import:** `https://www.figma.com/make/u2M6TCLvqHe7BbJLhkmJUM` (`fileKey = u2M6TCLvqHe7BbJLhkmJUM`, ghi nhận tại `teecraft-web-app/.figma/entity_refs.json`)
- **Bộ tài liệu chuẩn hóa đi kèm:**
  - Đặc tả Figma thống nhất: `teecraft-web-app/TEECRAFT_FINAL_PACKAGE/03_FINAL_DELIVERABLES/TEECRAFT_UNIFIED_FIGMA_SPEC.md`
  - Ma trận 3 nguồn UI/UX: `teecraft-web-app/TEECRAFT_FINAL_PACKAGE/03_FINAL_DELIVERABLES/TEECRAFT_UI_UX_BENCHMARK_MATRIX.md`
  - Đối chiếu 17 ảnh thực tế 1:1: `UI_UX_COMPARISON/SO_SANH_1_1_TEECRAFT_VS_NGUON_THAM_KHAO.md`

---

## 1. Nguyên tắc Cốt lõi & 3 Nguồn Tham chiếu Xuyên suốt

### 1.1. Khóa cứng đúng 3 nguồn UI/UX thực tế (Tương đồng bố cục 1:1)
1. **TeeFury (`https://teefury.com/`):** Design System (`#FFFFFF`, `#F7F9FA`, `#F1F1F1`, `#00B9BD`, `#5534EB`, `Plus Jakarta Sans`), Header 4 mục, Trang chủ, Danh mục lưới 4 cột (không ô màu dưới thẻ áo), Chi tiết sản phẩm (PDP) 2 cột, Giỏ hàng và Checkout 2 cột.
2. **Printify (`https://printify.com/`):** Cổng **Nhà thiết kế** (Wizard 3 bước, Trình dựng Mockup 2D vùng in nét đứt `35×45 cm` + lưới chọn màu phôi 2 cột, Bộ sưu tập 6 trạng thái) và Cổng **Xưởng in đối tác** (`Print Provider`: hàng đợi sản xuất, tải tệp in 24h, chuyển bước 1 chiều, Thu hồi/In lại, đối soát thu nhập).
3. **Shopee (`https://shopee.vn/` — Buyer & Seller Centre):**
   - **Khách hàng:** Thanh tab ngang `Đơn hàng của tôi` theo vòng đời đơn + thanh tiến trình **Đổi/Trả 5 giai đoạn**.
   - **Quản trị sàn:** Thanh tab ngang `Quản lý đơn hàng`, `Xét duyệt Đổi/Trả` có chọn **4 thẻ Bên chịu trách nhiệm**, và `Tài chính & Đối soát` theo bố cục 2 cột **`Tổng quan doanh thu` (`My Income`)** (`Sẽ thanh toán — Tạm giữ 7 ngày` bên trái vs `Đã thanh toán & Khả dụng` 3 ô bên phải — **không dùng thanh phần trăm 4 màu tự vẽ**).

### 1.2. Cơ chế kế thừa 3 mức (SKIP / PATCH / BUILD NEW)
- **SKIP (Giữ nguyên):** Khung Header/Footer, Trang chủ sáng, lưới 4 cột Danh mục, Giỏ hàng cơ bản, Đăng nhập cơ bản.
- **PATCH (Vá cục bộ theo chuẩn mới):**
  - **Thẻ sản phẩm (`ProductCard`):** Chỉ hiện ảnh, danh mục, tên mẫu, `bởi <Tác giả>`, giá bán, đánh giá — **bỏ toàn bộ chấm màu bên dưới thẻ** (chỉ chọn màu khi vào PDP).
  - **Thanh toán (`Checkout` & `Confirmation`):** Chỉ hiện `VNPay`, `MoMo`, `VietQR` — **bỏ toàn bộ chữ `Sandbox`, khung giả lập `Timeout` và thanh chuyển nhanh trạng thái**.
  - **Duyệt SHTT (`P3ModerationPanel`):** Tách **2 kiểm tra kỹ thuật tự động đạt chuẩn** (`≥ 300 DPI`, `vùng in 35×45 cm`) + **3 tiêu chí SHTT cốt lõi** có nút **`Đạt cả 3`** và nút **`Báo vi phạm`** gắn thẳng vào modal từ chối.
  - **Tài chính (`P4FinancePanel`):** Dùng bố cục **2 cột `Tổng quan doanh thu` chuẩn Shopee `My Income`** + tab gạch chân bên dưới.
- **BUILD NEW (Dựng mới chuyên sâu):** Cụm **Nhà thiết kế** (Upload Wizard 3 bước + Mockup 2D), **Xưởng in đối tác** (Hàng đợi + Thu hồi/In lại + Đối soát), **Kiểm duyệt SHTT & Điều phối sản xuất + Webhook Monitor**, **Tra cứu OTP & Đổi/Trả 5 giai đoạn**, và **4 màn hình Mobile `390px`**.

### 1.3. Giao diện thuần Việt sạch & Ranh giới dữ liệu
- **Thuần Việt 100% trên bề mặt UI:** Ẩn hoàn toàn mã phân hệ (`P1–P4`), mã môn học (`EC312`), mã chức năng (`UC-...`, `FR-...`), mã HTTP (`200`, `403`, `409`), tên bảng CSDL, chuỗi hash/token dài và các nút `Chế độ mô phỏng demo` thừa trên mặt ngoài giao diện chính.
- **Ánh xạ ngầm 1–1 về Từ điển Trạng thái Backend (CSDL 35 bảng):**
  - `Design` (6 trạng thái): `Bản nháp`, `Chờ duyệt`, `Đang kiểm duyệt`, `Đang bán`, `Từ chối`, `Đã gỡ (SHTT)`.
  - `ProductionOrder` (8 trạng thái): `Chờ gửi xưởng`, `Đang gửi xưởng`, `Xưởng đã tiếp nhận`, `Đang thử gửi lại`, `Lỗi gửi xưởng`, `Đang in`, `Đã đóng gói`, `Đã thu hồi`.
  - `WebhookLog` (4 trạng thái): `Đang chờ`, `Thành công`, `Thất bại`, `Chờ thử lại`.
- **Tách bạch MVP Core với `[PHASE 2]`:** Tính năng khách tự tải ảnh cá nhân chỉ hiển thị ở dạng teaser `Sắp ra mắt` trên PDP và tab phụ trong Kiểm duyệt.
- **Sẵn sàng đón dữ liệu crawl 500 sản phẩm trên Web:** Không đổ 500 sản phẩm vào file Figma; trên thiết kế chuẩn bị sẵn khung tên tối đa 2 dòng, ảnh cố định tỉ lệ `object-fit: cover` và phân trang rút gọn (`« 1 2 3 ... 21 »`).

---

## 2. Cấu trúc Tổ chức Trang trong Bộ Figma (4 Vai trò · 7 Phân khu)

| Tên Page Figma | Vai trò / Đối tượng | Nội dung chính |
| :--- | :--- | :--- |
| **`00_Design_System`** | Dùng chung | Bảng màu TeeFury Light-Modern (`#FFFFFF`, `#F7F9FA`, `#00B9BD`, `#5534EB`), Typography `Plus Jakarta Sans`, lưới 8px, Semantic Badges, Product Card sạch (không chấm màu), Tabs ngang Shopee, Modals/Drawers. |
| **`01_Storefront_Customer`** | Khách hàng (`1440px` + `390px`) | Trang chủ, Danh mục 4 cột, Chi tiết áo (PDP) + Mockup 2D & chọn màu, Giỏ hàng, Checkout (`VNPay / MoMo / VietQR` + chính sách POD 7 ngày), Kết quả thanh toán, Tài khoản (NĐ 13/2023), Đơn hàng của tôi (Tab ngang Shopee + nút hủy trước khi in). |
| **`02_Designer_Portal`** | Nhà thiết kế | Dashboard & Thư viện 6 trạng thái, Upload Wizard 3 bước (`Kiểm tra ≥ 300 DPI` → `Mockup 2D vùng in nét đứt + lưới màu 2 cột` → `Metadata & Gửi duyệt`), Nộp phiên bản mới khi bị từ chối, Thu nhập tác giả. |
| **`03_Factory_Portal`** | Xưởng in đối tác | Tổng quan xưởng, Hàng đợi sản xuất (tải tệp in 24h, chuyển tiến độ 1 chiều: `Xác nhận nhận đơn` → `Đang in` → `Hoàn tất đóng gói`), Yêu cầu hủy & In lại, Đối soát thu nhập xưởng. |
| **`04_Admin_Fulfillment`** | Quản trị viên (Kiểm duyệt & Vận hành) | Tổng quan KPI, Duyệt thiết kế SHTT (`2 tự động + 3 tiêu chí` có `Đạt cả 3` & `Báo vi phạm`, link bảo mật 15p, Modal Takedown), Quản lý Đơn hàng (Tab ngang Seller Centre), Điều phối Sản xuất 8 trạng thái, Webhook Monitor 5 cột (ẩn JSON vào Drawer) + Failover có đối soát, Danh mục phôi áo. |
| **`05_AfterSales_Finance`** | Khách hàng & Quản trị Hậu mãi | Tra cứu OTP (`/track`, hạn 5p, khóa 15p khi sai ≥ 5 lần), Cổng Đổi/Trả 5 giai đoạn + tạo phiếu 3 bước có ảnh/video bằng chứng, Quản lý Giao vận 3PL, Xét duyệt Đổi trả (chọn 4 thẻ Bên chịu trách nhiệm), Tài chính & Đối soát (bố cục 2 cột `Tổng quan doanh thu` chuẩn Shopee `My Income`). |
| **`06_Prototype_Flows`** | Thuyết trình Demo | Nối 4 luồng tương tác khép kín (`Khách mua hàng`, `Designer tạo mẫu & Admin duyệt`, `Xưởng in xử lý lệnh`, `Khách OTP & Đổi trả 5 giai đoạn`). |

---

## 3. Ma trận Đặc tả Màn hình Đã Đồng bộ

| Mã | Màn hình / Modal | Nguồn tham chiếu | Mức xử lý | Yêu cầu Giao diện & Nghiệp vụ Bắt buộc |
| :--- | :--- | :--- | :--- | :--- |
| **S01** | Trang chủ & Danh mục 4 cột | TeeFury | SKIP / PATCH | Lọc theo chủ đề, màu phôi, size, phôi áo, giá. Thẻ áo chỉ có ảnh, danh mục, tên mẫu, `bởi <Tác giả>`, giá, lượt bán (**không có chấm màu dưới thẻ**). |
| **S02** | Chi tiết sản phẩm (PDP) | TeeFury | PATCH | Bố cục 2 cột 1:1 TeeFury: Gallery + thumbnail trái; Tên tác giả màu Teal, badge `★ Bán chạy`, giá, pill loại áo, dropdown Teal, **chọn màu phôi áo**, size `S–3XL`, bảng size, chuyển `Mặt trước / Mặt sau`, chính sách POD 7 ngày, teaser `[Sắp ra mắt]`. |
| **S03** | Giỏ hàng & Checkout | TeeFury | PATCH | Bắt buộc tích đồng ý Chính sách đổi trả POD 7 ngày mới mở khóa nút thanh toán. Chỉ hiển thị `VNPay`, `MoMo`, `VietQR` (không `Sandbox`, không `Timeout`). |
| **S04** | Tài khoản & Đơn hàng của tôi | Shopee Buyer | PATCH | Đăng ký có đồng thuận dữ liệu cá nhân (NĐ 13/2023). Đơn của tôi dùng **tab ngang Shopee** + thanh tiến trình 5 bước + nút Yêu cầu hủy đơn (tự chặn khi xưởng đã in). |
| **S05** | Mobile Storefront (`390px`) | TeeFury / Shopee | BUILD NEW | 4 màn hình di động: Trang chủ/Danh mục, Chi tiết áo, Checkout, Tra cứu OTP & Đổi/Trả. |
| **D01–D02** | Kênh Nhà thiết kế & Mockup 2D | Printify | BUILD NEW | Lọc đủ 6 trạng thái; Wizard 3 bước (`300 DPI` → `Mockup 2D vùng in nét đứt + lưới chọn màu 2 cột sạch` → `Gửi duyệt`); tạo phiên bản mới khi bị từ chối. |
| **F01–F02** | Kênh Xưởng in đối tác | Printify | BUILD NEW | Hàng đợi sản xuất, tải tệp in (24h), cập nhật tiến độ 1 chiều, xử lý Yêu cầu hủy / In lại và Đối soát công in. |
| **A01–A03** | Admin Tổng quan & Duyệt SHTT | Printify | PATCH / BUILD NEW | Hàng đợi duyệt + link bảo mật 15p + zoom/đổi nền áo + **2 kiểm tra kỹ thuật tự động + 3 tiêu chí SHTT** (`Đạt cả 3` / `Báo vi phạm`) + Modal Từ chối + Modal Takedown (không nút tự hoàn tiền tại khâu duyệt). |
| **A04–A05** | Quản lý Đơn, Điều phối SX & Webhook | Shopee / Printify | PATCH / BUILD NEW | Đơn hàng dùng **tab ngang Seller Centre**; Điều phối SX 8 trạng thái + Hủy 2 pha; Webhook 5 cột đóng mặc định JSON vào Drawer; Failover bắt buộc đối soát xưởng cũ. |
| **A06–A07** | Tra cứu OTP & Đổi/Trả 5 giai đoạn | Shopee Buyer / Seller | BUILD NEW | OTP 5p (khóa 15p sau ≥ 5 lần sai) + Timeline 3PL; Đổi/Trả 5 giai đoạn + bắt buộc ảnh/video bằng chứng; Admin chọn **1 trong 4 thẻ Bên chịu trách nhiệm** trước khi duyệt hoàn tiền. |
| **A08–A09** | Giao vận 3PL & Tài chính `My Income` | Shopee Seller Centre | BUILD NEW | Giao vận theo dõi tối đa 3 lần giao thất bại; Tài chính dùng đúng **card 2 cột `Tổng quan doanh thu`** (`Sẽ thanh toán` vs `Đã thanh toán & Khả dụng`) + tab gạch chân bên dưới (bỏ thanh phần trăm 4 màu). |

---

## 4. Tiêu chí Nghiệm thu trước khi Chèn Báo cáo Word (Mục 4.3)
1. **Đồng bộ 100% giữa Figma Make (`u2M6TCLvqHe7BbJLhkmJUM`), Code (`teecraft-web-app`) và Tài liệu (`TEECRAFT_FINAL_PACKAGE/`):** Không còn chấm màu dưới thẻ áo, không còn `VNPay Timeout`/`Sandbox`, không còn thanh phần trăm tự vẽ ở Tài chính.
2. **Sẵn sàng cho cả Web thật & Báo cáo Word:** Có đủ màn hình Desktop `1440px` cho 4 vai trò (`Khách hàng`, `Nhà thiết kế`, `Quản trị viên`, `Xưởng in đối tác`), bổ sung 4 màn hình Mobile `390px` khi dựng Figma Design tĩnh để xuất ảnh sắc nét chèn vào Mục 4.3 Báo cáo Word.
