# ĐỐI CHIẾU GIAO DIỆN 1:1 — TEECRAFT VS NGUỒN THAM KHẢO THỰC TẾ

- **Ngày chụp & xác minh:** `06/12/2026` (Desktop `1440 × 900`, chụp trực tiếp từ TeeCraft `http://localhost:5173/` và các trang công khai của **TeeFury**, **Printify**, **Shopee**).
- **Nguyên tắc thiết kế:** Giữ **mức tương đồng bố cục & luồng thao tác 1:1** với nguồn tham khảo (TeeFury cho Cửa hàng, Printify cho Nhà thiết kế & Xưởng in, Shopee Buyer/Seller Centre cho Đơn hàng, Đổi trả & Tài chính) để người dùng và giảng viên nhìn vào nhận ra ngay cơ sở tham khảo; chỉ Việt hóa và giữ lại những ràng buộc bắt buộc của mô hình POD.

---

## Giải trình minh bạch về số liệu phân chia dòng tiền

- Các con số `280.000đ` (`Xưởng in 140.000đ` / `Sàn 65.000đ` / `Designer 45.000đ` / `Giao vận 30.000đ`) xuất phát từ **giả định đơn hàng mẫu chuẩn trong tài liệu nghiệp vụ P4** (`TEECRAFT_FINAL_PACKAGE/01_SUBSYSTEMS_SYNCED/P4/01_FR_NFR/p4_fr_nfr_unified.md`, Mục 4.2), dùng để minh họa hạch toán công nợ 4 bên — **không phải tỷ lệ phần trăm từ giao diện Shopee**.
- Vì vậy, trong bản cập nhật này đã **gỡ bỏ hoàn toàn biểu đồ thanh ngang 4 màu (50% / 23% / 16% / 11%)** khỏi trang Tài chính và thay bằng **bố cục 2 cột `Tổng quan doanh thu` chuẩn Shopee Seller Centre (`My Income`)**.

---

## Cặp 1: Trang chủ Cửa hàng — TeeFury (`teefury.com`) vs TeeCraft

| Nguồn tham khảo 1:1: TeeFury Home | TeeCraft: Trang chủ Cửa hàng |
| :---: | :---: |
| ![TeeFury Home](screenshots_1_1/ref_01_teefury_home.png) | ![TeeCraft Home](screenshots_1_1/teecraft_01_home.png) |

- **Điểm giống 1:1:** Thanh Header màu Teal `#00B9BD` cố định trên cùng; logo chữ trắng tối giản; cụm icon tròn nền trắng (`Tìm kiếm`, `Giỏ hàng`) bên phải; trưng bày 2 mẫu nổi bật dạng thẻ lớn kèm dòng ghi nhận tác giả (`BY ...` → `bởi Linh Nguyễn`).
- **Tùy biến tối thiểu:** Thay banner đối đầu 24h thành hero sáng rõ + 4 mục danh mục nhanh bên dưới.

---

## Cặp 2: Trang Danh mục Sản phẩm — TeeFury Catalog vs TeeCraft Catalog

| Nguồn tham khảo 1:1: TeeFury New Releases | TeeCraft: Trang Sản phẩm (đã bỏ ô màu dưới thẻ) |
| :---: | :---: |
| ![TeeFury Catalog](screenshots_1_1/ref_02_teefury_catalog.png) | ![TeeCraft Catalog](screenshots_1_1/teecraft_02_catalog.png) |

- **Điểm giống 1:1:** Lưới **4 cột** thẻ sản phẩm trên nền trắng sạch, bo góc ảnh nhẹ, icon trái tim ở góc ảnh, tên mẫu gọn bên dưới.
- **Điều chỉnh theo góp ý:** Đã **xóa toàn bộ các chấm màu bên dưới thẻ sản phẩm** ở Trang chủ và Danh mục; chỉ hiển thị tên tác giả `bởi <Tên>`, giá bán và lượt bán. Việc chọn màu chỉ thực hiện khi bấm vào Chi tiết sản phẩm.

---

## Cặp 3: Trang Chi tiết Sản phẩm (PDP) — TeeFury PDP vs TeeCraft PDP

| Nguồn tham khảo 1:1: TeeFury Product Detail | TeeCraft: Chi tiết Sản phẩm (PDP) |
| :---: | :---: |
| ![TeeFury PDP](screenshots_1_1/ref_03_teefury_pdp.png) | ![TeeCraft PDP](screenshots_1_1/teecraft_03_pdp.png) |

- **Điểm giống 1:1 (nhìn nhận ra ngay):**
  - **Cột trái:** Khung ảnh vuông lớn + 3 ảnh thu nhỏ bên dưới + 2 nút tròn nổi (`Chia sẻ`, `Yêu thích`).
  - **Cột phải:** Dòng tác giả màu Teal (`hypertwenty` → `bởi An Lê`), huy hiệu vàng `★ TopSeller` → `★ Bán chạy`, tiêu đề đậm, giá bán màu xanh lá cạnh giá gốc gạch ngang, nhóm nút pill chọn loại áo (`Tee` → `Áo thun Cổ tròn` tô nền Teal `#00B9BD`), cặp dropdown bo tròn màu Teal (`Gender` / `Style` → `Giới tính / Form` / `Dòng phôi áo`).
- **Tùy biến cho POD Việt Nam:** Đặt cụm chọn màu phôi áo + size `S–3XL` + nút `Thêm vào giỏ hàng` tím `#5534EB` ngay dưới, kèm chuyển `Mặt trước / Mặt sau` và khung `Chính sách đổi trả POD 7 ngày`.

---

## Cặp 4: Thanh toán — Checkout gọn sạch (`VNPay / MoMo / VietQR`)

| TeeCraft: Trang Thanh toán (đã bỏ `Sandbox` & `Timeout`) |
| :---: |
| ![TeeCraft Checkout](screenshots_1_1/teecraft_04_checkout.png) |

- **Áp dụng:** Form 2 cột (trái: địa chỉ, vận chuyển, chọn phương thức thanh toán `VNPay`, `MoMo`, `VietQR`; phải: tóm tắt đơn + hộp kiểm bắt buộc đồng ý chính sách POD 7 ngày). Không còn các hộp mô phỏng `Sandbox` hay `Timeout`.

---

## Cặp 5: Cổng Nhà thiết kế (Mockup 2D) — Printify Product Creator vs TeeCraft Designer

| Nguồn tham khảo 1:1: Printify Product Creator | TeeCraft: Kênh Nhà thiết kế — Bước 2 Mockup 2D |
| :---: | :---: |
| ![Printify Product Creator](screenshots_1_1/ref_04_printify_creator.png) | ![TeeCraft Designer Mockup](screenshots_1_1/teecraft_07_designer_mockup.png) |

- **Điểm giống 1:1:**
  - **Vùng giữa:** Phôi sản phẩm đặt trung tâm trên nền xám nhạt, bên trong có **khung vùng in nét đứt** (`35×45 cm`), phía trên/dưới có nút chuyển `Front / Back` (`Mặt trước / Mặt sau`).
  - **Cột phải:** Khối chọn màu phôi áo dạng lưới sạch (đã sửa lỗi chồng chữ thành 2 cột gọn gàng) và các thanh chỉnh tọa độ `X / Y`, tỉ lệ, góc xoay cập nhật tức thì như bảng thông số bên phải của Printify.

---

## Cặp 6: Cổng Xưởng in & Thẩm định SHTT — Printify Print Providers vs TeeCraft

| Nguồn tham khảo 1:1: Printify Print Providers | TeeCraft: Cổng Xưởng in đối tác |
| :---: | :---: |
| ![Printify Print Providers](screenshots_1_1/ref_05_printify_providers.png) | ![TeeCraft Factory Portal](screenshots_1_1/teecraft_11_factory.png) |

| TeeCraft: Quản trị Duyệt thiết kế SHTT (2 kiểm tra tự động + 3 tiêu chí SHTT) |
| :---: |
| ![TeeCraft Admin Moderation](screenshots_1_1/teecraft_08_admin_moderation.png) |

- **Áp dụng từ Printify:** Thanh lọc trạng thái dạng pill phía trên (`Tất cả đơn`, `Chờ xưởng xác nhận`, `Đã tiếp nhận`, `Đang in trên chuyền`, `Đã đóng gói chờ giao`, `Đã thu hồi hủy đơn`), nút `Tải tệp in (24h)` và cập nhật tiến độ 1 chiều. Màu chữ bảng đã sửa sang `#222222` rõ nét.
- **Khối Thẩm định SHTT:** Tách 2 kiểm tra kỹ thuật tự động (`≥ 300 DPI`, `vùng in 35×45 cm`) thành thẻ xanh cố định; 3 tiêu chí SHTT còn lại có nút **`Đạt cả 3`** và **`Báo vi phạm`** gắn thẳng vào modal từ chối.

---

## Cặp 7: Đơn hàng, Đổi trả & Tài chính — Chuẩn Shopee Buyer & Seller Centre

> *Lưu ý:* Trang `banhang.shopee.vn/edu/home` truy cập công khai bình thường (`ref_06_shopee_edu.png`), còn các màn hình giao dịch thật (`Đơn mua`, `Quản lý đơn`, `Doanh thu của tôi`) yêu cầu đăng nhập tài khoản cá nhân nên không chụp nội bộ; giao diện TeeCraft đối chiếu đúng cấu trúc chuẩn của Shopee Buyer & Seller Centre.

| Nguồn công khai: Shopee Uni (`banhang.shopee.vn/edu`) | TeeCraft: Tài chính & Đối soát (Chuẩn `My Income` 2 cột) |
| :---: | :---: |
| ![Shopee Edu](screenshots_1_1/ref_06_shopee_edu.png) | ![TeeCraft Admin Finance](screenshots_1_1/teecraft_10_admin_finance.png) |

| Khách hàng: `Đơn hàng của tôi` (Tab ngang Shopee Buyer) | Khách hàng: `Đổi/Trả 5 giai đoạn` |
| :---: | :---: |
| ![TeeCraft My Orders](screenshots_1_1/teecraft_05_my_orders.png) | ![TeeCraft Returns](screenshots_1_1/teecraft_06_returns.png) |

| Quản trị: `Quản lý đơn hàng` (Tab ngang Seller Centre) |
| :---: |
| ![TeeCraft Admin Orders](screenshots_1_1/teecraft_09_admin_orders.png) |

- **Tài chính (`teecraft_10_admin_finance.png`):** Áp dụng cấu trúc 2 cột `Tổng quan doanh thu` của **Shopee Seller Centre (`My Income`)**: cột trái **`Sẽ thanh toán`** (`45.000 đ` — đang tạm giữ đối soát 7 ngày + nút lọc); cột phải **`Đã thanh toán & Khả dụng`** gồm 3 ô số liệu đặt cạnh nhau (`Sẵn sàng chi trả`, `Chi trả Nhà thiết kế` kỳ 15/12, `Công nợ Xưởng & 3PL`), phía dưới là thanh tab gạch chân (`Chi tiết sổ cái`, `Chi trả Nhà thiết kế`, `Đối soát Xưởng & Giao vận`).
- **Đơn hàng (`teecraft_05_my_orders.png`, `teecraft_09_admin_orders.png`):** Dùng hàng tab ngang chuẩn Shopee có bộ đếm từng trạng thái; chữ cột mã đơn đã sửa đậm rõ nét.
