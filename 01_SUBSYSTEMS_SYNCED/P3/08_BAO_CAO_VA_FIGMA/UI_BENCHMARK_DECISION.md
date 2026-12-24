# QUYẾT ĐỊNH CHỌN CHUẨN GIAO DIỆN UI/UX TEECRAFT (NGUỒN POD DUY NHẤT: TEEFURY)

**Ngày cập nhật:** 02/12/2026  
**Website POD tham chiếu duy nhất:** **TeeFury** (`https://teefury.com/`)  
**Phạm vi kiểm tra thực tế (Desktop `1440×900`, HTTP 200, không bị Cloudflare/Captcha chặn):**
- Trang chủ: `https://teefury.com/` → `ui_reference/teefury_01_home.png`
- Trang Danh mục áo thun: `https://teefury.com/collections/weeklies` → `ui_reference/teefury_02_catalog.png`
- Trang Chi tiết sản phẩm (PDP): `https://teefury.com/products/tee-mens-heavyweight-best-christmas-friends` → `ui_reference/teefury_03_pdp.png`

---

## 1. Lý do chọn TeeFury làm nguồn chuẩn duy nhất

1. **Truy cập thực tế ổn định 100%:** Các nền tảng khác đã kiểm tra như `spreadshirt.com`, `bonfire.com`, `teepublic.com`, `threadless.com` đều trả về HTTP 403 / tường chặn Cloudflare. TeeFury tải đầy đủ DOM, Computed CSS và toàn bộ ảnh mockup áo thun.
2. **Đúng 100% ngành hàng POD áo thun nghệ sĩ độc lập:** Mỗi sản phẩm là một artwork độc bản gắn tên tác giả (`By <Artist>`), hỗ trợ chọn kiểu dáng phôi áo (`Mens`, `Womens`, `Heavyweight`), chọn màu phôi áo qua swatch màu thực tế và chọn size `S–3XL`.
3. **Tông màu sáng – hiện đại – khác hẳn cam–đen cũ:** Nền trang trắng tinh `#FFFFFF` kết hợp nền trưng bày `#F1F1F1` / `#F7F9FA`, màu thương hiệu **Aqua Teal (`#00B9BD`)** và nút chuyển đổi chính **Indigo (`#5534EB`)**, bỏ hoàn toàn các mảng nền đen nặng và cam chói.

---

## 2. Thông số Computed CSS trích xuất trực tiếp từ TeeFury (`1440×900`)

| Token ngữ nghĩa | Mã HEX thật | Giá trị đo trên TeeFury | Vai trò trên TeeCraft (Storefront + Admin P3) |
| :--- | :--- | :--- | :--- |
| `bg/canvas` | `#FFFFFF` | `rgb(255, 255, 255)` | Nền trang chính, header, thẻ sản phẩm, nền bảng & sidebar sáng |
| `bg/surface-subtle` | `#F7F9FA` | Tông sáng phụ đồng bộ `#F1F1F1` | Nền khu vực Admin Canvas, Footer sáng, khung bộ lọc |
| `bg/mockup-neutral` | `#F1F1F1` | `rgb(241, 241, 241)` | Nền khung ảnh mockup áo thun & khung kiểm duyệt ảnh |
| `brand/primary` | `#00B9BD` | `rgb(0, 185, 189)` | Thanh điều hướng, pill kiểu áo đang chọn, tên Designer (`#007A7E` đủ tương phản) |
| `brand/primary-hover` | `#00999D` | Biến thể đậm hơn của `#00B9BD` | Thanh thông báo trên cùng, hover của nút/liên kết Teal |
| `brand/primary-soft` | `#E6F8F8` | Tint nền nhẹ 10% của `#00B9BD` | Nền mục đang chọn trên Sidebar, nền banner sáng |
| `brand/cta` | `#5534EB` | `rgb(85, 52, 235)` | Nút CTA chính (`Thêm vào giỏ hàng`, `Đặt hàng ngay`, badge giỏ hàng) |
| `brand/cta-hover` | `#4324D6` | Biến thể đậm hơn của `#5534EB` | Trạng thái Hover của nút CTA chính |
| `brand/cta-soft` | `#EEECFD` | Tint nền nhẹ của `#5534EB` | Thẻ nhấn nổi bật, chế độ mô phỏng demo |
| `text/primary` | `#222222` | `rgb(34, 34, 34)` | Tiêu đề, tên áo thun, giá bán, chữ Footer |
| `text/secondary` | `#525B65` | `#2B3133` làm mềm nhẹ | Mô tả sản phẩm, menu điều hướng, nội dung phụ |
| `border/default` | `#E3E8EE` | Viền xám sáng | Viền thẻ, viền ô nhập liệu, đường kẻ phân cách |

### Quy cách bo góc & Typography:
- **Font chữ (hỗ trợ đầy đủ dấu tiếng Việt):** `Plus Jakarta Sans` (thay thế tương đương cho `Gotham` của TeeFury); `JetBrains Mono` chỉ dùng bên trong tab xem JSON kỹ thuật.
- **Bo góc:** Nút CTA chính dạng pill `999px` (`25px–30px` trên TeeFury); pill kiểu áo/lọc `20px`; input & nút phụ `10px`; card/drawer `12px–14px`.

---

## 3. Quy chuẩn bố cục áp dụng từ TeeFury

1. **Header & Announcement:** Thanh thông báo nền Teal `#00999D` chữ trắng; Header trắng `#FFFFFF` (`76px`), gạch chân active `#00B9BD`.
2. **Hero & Showcase sáng:** Nền gradient sáng `#EDFCPC → #F3F1FF`, bố cục chia 2 cột làm nổi bật mẫu áo thun sáng rõ bên phải và CTA pill Indigo bên trái.
3. **Product Card 4 cột (`.collection-product`):** Ảnh mockup nền `#F1F1F1`, tên mẫu áo, dòng tác giả `bởi <Designer>` màu Teal `#007A7E`, chấm chọn màu phôi áo và giá bán — không dính badge/nhãn kỹ thuật nội bộ.
4. **Product Detail Page (PDP) 2 cột:** Gallery mockup nhiều góc trái + thông tin mua hàng phải gồm tên mẫu, tác giả, chọn kiểu phôi pill `#00B9BD`, chấm màu phôi áo, size `S–XXL` + bảng size, nút pill `"Thêm vào giỏ hàng"` `#5534EB`.
5. **Admin & Phân hệ P3 sáng sạch:** Toàn bộ Sidebar, KPI Cards, thanh trạng thái và Footer dùng nền sáng `#FFFFFF` / `#F7F9FA`; ẩn toàn bộ tên bảng CSDL, mã học thuật và công cụ mô phỏng vào bên trong Drawer/Modal và công tắc `"Chế độ mô phỏng demo"`.
