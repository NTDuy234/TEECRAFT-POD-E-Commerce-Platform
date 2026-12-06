# MA TRẬN ĐỐI CHIẾU UI/UX XUYÊN SUỐT TEECRAFT (3 NGUỒN CHUẨN NGÀNH)

- **Dự án:** Sàn Thương mại Điện tử Print-on-Demand **TeeCraft** (EC312 – Nhóm 3)
- **Nguyên tắc tinh gọn:** Chỉ dùng **đúng 3 hệ thống thực tế có chiều sâu** làm chuẩn thiết kế xuyên suốt từ đầu đến cuối cho toàn bộ 4 vai trò (**Khách hàng**, **Nhà thiết kế**, **Quản trị sàn**, **Xưởng in đối tác**), đảm bảo thống nhất ngôn ngữ thị giác, thao tác trực quan và thuần Việt 100% trên giao diện người dùng.

---

## 1. Kiến trúc 3 trụ cột tham chiếu xuyên suốt

| Trụ cột nguồn | Phạm vi đảm nhận chính | Vai trò được phục vụ | Lý do chọn làm chuẩn xuyên suốt |
| :--- | :--- | :--- | :--- |
| **1. TeeFury**<br>(`https://teefury.com/`) | Hệ thống màu sắc, font chữ, bố cục Cửa hàng (Trang chủ, Danh mục, Thẻ sản phẩm, Chi tiết sản phẩm, Giỏ hàng, Thanh toán & 3 trạng thái kết quả thanh toán) | **Khách hàng** | Chuẩn thẩm mỹ sàn áo thun POD nền trắng sạch, tương phản tốt (`#00B9BD` Teal / `#5534EB` Indigo), thẻ sản phẩm tôn vinh tác phẩm (`bởi <Tác giả>`) và phễu mua hàng gọn nhẹ |
| **2. Printify**<br>(`https://printify.com/`) | Toàn bộ quy trình **Nhà thiết kế** (Wizard tải file 3 bước, Trình dựng Mockup 2D vùng in nét đứt, Bộ sưu tập 6 trạng thái) & **Xưởng in đối tác** (Hàng đợi sản xuất, tải tệp in, cập nhật tiến độ 1 chiều, Thu hồi/In lại, đối soát công in) | **Nhà thiết kế** & **Xưởng in** | Chuẩn đầu ngành POD toàn cầu về `Product Creator` (cảnh báo độ phân giải `!`, chọn màu phôi áo, căn giữa vùng in an toàn) và cổng `Print Provider` |
| **3. Shopee**<br>(`https://shopee.vn/` – Buyer & Seller Centre) | Toàn bộ vòng đời **Đơn hàng**, **Theo dõi giao vận / OTP**, **Cổng Đổi trả 5 giai đoạn** cho Khách hàng và **Bảng điều khiển Quản trị** (Quản lý đơn theo tab ngang, Xét duyệt đổi trả 4 bên chịu lỗi, Dòng tiền tạm giữ 7 ngày vs Sẵn sàng chi trả) | **Khách hàng** & **Quản trị sàn** | Quen thuộc tuyệt đối với người dùng Việt Nam; mô hình `Đang tạm giữ` vs `Sẵn sàng chi trả` và tiến trình `Trả hàng/Hoàn tiền` 5 giai đoạn cực kỳ minh bạch, dễ đọc |

---

## 2. Bản đồ đối chiếu chi tiết từng màn hình & thành phần UI/UX

### Phân khu A — Cổng Mua sắm & Thanh toán Khách hàng (Nguồn chính: TeeFury + Shopee Buyer)

| Nhóm màn hình | Nguồn đối chiếu | Chuẩn bố cục & hành vi UI/UX áp dụng vào TeeCraft |
| :--- | :--- | :--- |
| **Hệ thống Thiết kế (Design System)** | **TeeFury** | Nền trắng `#FFFFFF`, nền phụ `#F7F9FA`, thẻ sản phẩm `#F1F1F1`, nút chính Indigo `#5534EB` (hover `#4324D6`), điểm nhấn Teal `#00B9BD`, viền `#E3E8EE`, chữ `#222222` / phụ `#525B65`, font `Plus Jakarta Sans`, bo pill `999px` cho nút & chip lọc. |
| **Thanh điều hướng (Header)** | **TeeFury** | Cố định trên cùng, cao `72px`, tối đa 4 mục chính (`Cửa hàng`, `Nhà thiết kế`, `Tra cứu đơn`, `Trợ giúp`), thanh tìm kiếm pill giữa và nút Giỏ hàng + Tài khoản bên phải. Tuyệt đối không chèn thanh chuyển vai trò kỹ thuật. |
| **Trang chủ & Danh mục (Home & Catalog)** | **TeeFury** | Hero banner tối đa 1–2 nút hành động; phía dưới là chip lọc thể loại/giá bo tròn và lưới **4 cột** thẻ sản phẩm. |
| **Thẻ sản phẩm (Product Card)** | **TeeFury** | Ảnh áo trên nền `#F1F1F1` tỉ lệ `4:5`, tên mẫu tối đa 2 dòng, dòng phụ `bởi <Tên nhà thiết kế>`, hàng chấm tròn màu phôi áo ngay dưới ảnh và giá bán VNĐ nổi bật. Không gắn mã DB hay thông số kỹ thuật. |
| **Chi tiết sản phẩm (PDP)** | **TeeFury** | Chia **2 cột**: Trái hiển thị ảnh Mockup 2D tương tác + bộ chuyển góc `Mặt trước / Mặt sau` + thu nhỏ các góc; Phải hiển thị tên áo, liên kết `bởi <Tác giả>`, giá, chọn dòng phôi áo (dạng pill), chọn màu (chấm màu), chọn kích cỡ `S–XXL` + nút mở Modal **Bảng kích cỡ & Thông số đo**, nút `Thêm vào giỏ hàng` lớn. |
| **Giỏ hàng & Thanh toán (Cart & Checkout)** | **TeeFury** | Giỏ hàng tách bảng danh sách + khung tóm tắt phí vận chuyển (`25.000đ`, miễn phí từ ngưỡng quy định). Checkout **2 cột**: Trái nhập địa chỉ, chọn phương thức thanh toán (`VNPay / MoMo / Thẻ / COD`); Phải tóm tắt đơn + **hộp kiểm bắt buộc** xác nhận chính sách in theo yêu cầu POD & đổi trả trong 7 ngày trước khi mở khóa nút `Đặt hàng & Thanh toán`. |
| **Kết quả Thanh toán (3 trạng thái)** | **TeeFury** | Sau bước xác nhận thanh toán, điều hướng thẳng về màn hình kết quả gọn 1 thẻ trung tâm với biểu tượng trực quan:<br>1. **Thành công:** Mã đơn hàng, thời gian dự kiến giao, nút `Theo dõi đơn hàng` & `Tiếp tục mua sắm`.<br>2. **Thất bại:** Lý do tiếng Việt rõ ràng (ví dụ: hết hạn mức / hủy giao dịch), giữ nguyên giỏ hàng + nút `Thử thanh toán lại`.<br>3. **Đang chờ đối soát:** Đồng hồ đếm ngược kiểm tra tự động khi cổng thanh toán phản hồi chậm, không báo lỗi oan cho khách. |
| **Đơn hàng của tôi & Theo dõi giao vận + OTP** | **Shopee (Buyer)** | Thanh tab ngang phân loại theo vòng đời đơn (`Tất cả \| Chờ thanh toán \| Đang in ấn \| Đang giao \| Hoàn thành \| Đổi trả \| Đã hủy`). Trong trang chi tiết đơn hàng của khách không cần đăng nhập có bước xác thực **OTP 6 số** (hiệu lực 5 phút; tạm khóa 15 phút nếu nhập sai từ 5 lần trở lên) rồi mở Timeline các chặng giao vận và lịch sử giao hàng (tối đa 3 lần giao lại nếu khách vắng mặt). |
| **Cổng Yêu cầu Đổi/Trả & Hoàn tiền 5 giai đoạn** | **Shopee (Buyer)** | Áp dụng đúng trải nghiệm **5 giai đoạn trực quan** ngay đầu trang + quy trình tạo yêu cầu 3 bước:<br>• **Thanh tiến trình 5 giai đoạn:** `1. Gửi yêu cầu` → `2. Chờ sàn kiểm tra` → `3. Đang xử lý đổi/in lại` → `4. Kiểm tra hàng hoàn` → `5. Đã hoàn tiền / Hoàn tất`.<br>• **Luồng tạo yêu cầu 3 bước:** Chọn sản phẩm & lý do (`Áo lỗi in / rách / sai mẫu`) → Chọn hình thức (`Đổi & in lại miễn phí` hoặc `Hoàn tiền`) + **bắt buộc tải ít nhất 1 ảnh/video bằng chứng** → Xác nhận gửi và nhận mã phiếu. |

---

### Phân khu B — Cổng Nhà thiết kế (Nguồn chính: Printify)

| Nhóm màn hình | Nguồn đối chiếu | Chuẩn bố cục & hành vi UI/UX áp dụng vào TeeCraft |
| :--- | :--- | :--- |
| **Wizard Tải tác phẩm 3 bước** | **Printify** | Chia 3 bước tuần tự có thanh tiến độ:<br>• **Bước 1 (Tải tệp & Kiểm tra chất lượng):** Kéo thả tệp `PNG / SVG`; kiểm tra ngay độ phân giải tối thiểu `300 DPI` và kích thước ảnh; nếu tệp kém chất lượng hiển thị **biểu tượng cảnh báo `!` màu cam/đỏ** và khóa nút sang bước 2.<br>• **Bước 2 (Dựng Mockup 2D):** Trình dựng `Product Creator` 3 vùng (cột trái chọn phôi áo & bật/tắt các màu phôi phù hợp; vùng giữa là khung áo SVG nền sáng có **khung nét đứt vùng in an toàn**, hỗ trợ phóng to/thu nhỏ, căn giữa tự động và chuyển góc `Mặt trước / Mặt sau`; cột phải hiển thị xem trước và thông số căn chỉnh thân thiện).<br>• **Bước 3 (Thông tin & Cam kết bản quyền):** Nhập tên tác phẩm, mô tả, thẻ tìm kiếm, tiền bản quyền mong muốn (VNĐ/áo) và đánh dấu cam kết tự sáng tác / không vi phạm bản quyền trước khi nhấn `Gửi duyệt`. |
| **Bộ sưu tập & Vòng đời 6 trạng thái** | **Printify** | Lưới thẻ tác phẩm kèm bộ lọc theo đúng 6 trạng thái hiển thị tiếng Việt (`Bản nháp`, `Chờ duyệt`, `Đang hiển thị`, `Bị từ chối`, `Tạm gỡ`, `Đã rút xuống`). Khi bị từ chối hoặc tạm gỡ, thẻ hiển thị ngay lý do cụ thể và nút `Tạo phiên bản chỉnh sửa mới` để giữ lịch sử minh bạch. |
| **Thu nhập tác giả** | **Printify** | Bảng tổng hợp số áo bán được theo mẫu, hoa hồng tạm tính, hoa hồng khả dụng và lịch sử đối soát chi trả hàng tháng. |

---

### Phân khu C — Cổng Xưởng in Đối tác (Nguồn chính: Printify Print Provider)

| Nhóm màn hình | Nguồn đối chiếu | Chuẩn bố cục & hành vi UI/UX áp dụng vào TeeCraft |
| :--- | :--- | :--- |
| **Hàng đợi sản xuất & Nhận lệnh in** | **Printify** | Phân vùng rõ 4 tab xử lý nhanh: `Chờ tiếp nhận`, `Đang in`, `Đã đóng gói`, `Yêu cầu hủy / Sự cố`. Mỗi thẻ lệnh in hiển thị ảnh thu nhỏ mẫu in, màu phôi, kích cỡ, số lượng, hạn chót bàn giao và nút `Tải tệp in gốc` (hiển thị thời hạn liên kết 24 giờ thân thiện, không lộ đường dẫn kỹ thuật hay mã băm dài). |
| **Cập nhật tiến độ sản xuất 1 chiều** | **Printify** | Cho phép bấm chuyển trạng thái tuần tự theo đúng quy trình xưởng: `Tiếp nhận lệnh` → `Đang in` → `Đã đóng gói` (kèm nhập mã vận đơn đóng gói khi chuyển sang bước bàn giao vận chuyển). Không cho quay ngược trạng thái đã hoàn tất để tránh sai lệch đơn hàng. |
| **Xử lý Yêu cầu Hủy & In lại** | **Printify** | Khi sàn gửi yêu cầu thu hồi đơn (do khách hủy kịp hoặc tác phẩm vi phạm): nếu xưởng chưa bấm vào máy in thì cho bấm `Chấp nhận hủy`; nếu đã đưa vào máy in thì hiển thị cảnh báo rõ và chuyển sang trạng thái từ chối hủy kèm lý do để Admin xử lý tầng tiếp theo. |
| **Đối soát công in & Hóa đơn xưởng** | **Printify** | Thống kê số lượng áo đã hoàn thành theo kỳ, đơn giá gia công từng loại phôi áo, khấu trừ đơn lỗi do xưởng (nếu có) và tổng tiền chờ sàn thanh toán. |

---

### Phân khu D — Bảng điều khiển Quản trị Sàn (Nguồn chính: Shopee Seller Centre + Printify)

| Nhóm màn hình | Nguồn đối chiếu | Chuẩn bố cục & hành vi UI/UX áp dụng vào TeeCraft |
| :--- | :--- | :--- |
| **Điều phối & Theo dõi Đơn hàng** | **Shopee (Seller Centre)** | Bố cục chuẩn Seller Centre với hàng **tab ngang theo luồng thời gian** (`Tất cả \| Chờ thanh toán \| Chờ gửi xưởng \| Đang in \| Giao thất bại \| Chuyển xưởng dự phòng \| Hoàn thành \| Đã hủy`) và 1 cột hành động ngữ cảnh ở mép phải. Khi chuyển xưởng dự phòng khi xưởng chính trễ hạn, bắt buộc mở hộp thoại **Đối soát tình trạng với xưởng cũ + đính kèm ảnh/biên bản xác nhận** trước khi cấp lệnh cho xưởng mới. |
| **Duyệt Bản quyền SHTT (Tiền kiểm & Hậu kiểm)** | **Printify** | Chia 2 hàng đợi rõ ràng:<br>• **Tiền kiểm mẫu mới:** So sánh ảnh thiết kế phóng to (liên kết bảo mật có hạn 15 phút), kiểm tra 5 tiêu chí SHTT dạng hộp kiểm bắt buộc trước khi bấm `Phê duyệt` hoặc `Từ chối` (bắt buộc nhập lý do).<br>• **Hậu kiểm khiếu nại (Gỡ mẫu vi phạm):** Khi có khiếu nại bản quyền hợp lệ, hiển thị danh sách từng đơn hàng đang bị ảnh hưởng phân tầng theo tiến độ (đơn chưa in được hủy & hoàn tiền tự động; đơn đã đóng gói/đang giao gắn cờ để bộ phận CSKH xử lý riêng, không thao tác nhầm). |
| **Xét duyệt Yêu cầu Đổi/Trả & Chọn 4 Bên chịu lỗi** | **Shopee (Seller Centre)** | Danh sách phiếu khiếu nại có nhãn thời hạn xử lý ưu tiên; khung chi tiết đặt ảnh/video bằng chứng của khách cạnh ảnh mẫu in chuẩn. Bắt buộc Admin chọn **1 trong 4 thẻ trực quan Bên chịu trách nhiệm** (`Lỗi Xưởng in`, `Lỗi Vận chuyển 3PL`, `Lỗi Sàn / Thiết kế`, `Khách đổi ý ngoài chính sách`) trước khi phê duyệt in lại miễn phí, hoàn tiền hay từ chối. |
| **Dòng tiền, Tạm giữ 7 ngày & Chi trả Hoa hồng** | **Shopee (Seller Centre — My Income)** | Áp dụng mô hình **Tổng quan doanh thu 2 cột** của Shopee Seller Centre:<br>• **Cột trái (`Sẽ thanh toán — Đang tạm giữ 7 ngày`):** Tổng tiền tạm giữ chờ hết hạn đối soát 7 ngày + nút lọc danh sách khoản đang giữ.<br>• **Cột phải (`Đã thanh toán & Khả dụng`):** Chia 3 chỉ số đặt cạnh nhau (`Sẵn sàng chi trả`, `Chi trả Nhà thiết kế` kỳ ngày 15 ngưỡng tối thiểu `200.000đ`, `Công nợ Xưởng & 3PL`).<br>• **Chi tiết doanh thu phía dưới:** Thanh tab ngang (`Chi tiết sổ cái`, `Chi trả Nhà thiết kế`, `Đối soát Xưởng & Giao vận`). |

---

## 3. Quy chuẩn lọc thông số kỹ thuật trên giao diện cuối (Áp dụng cho mọi màn hình Figma)

1. **Ngôn ngữ thuần Việt nhất quán:** Toàn bộ nhãn nút, tiêu đề, bộ lọc, trạng thái hiển thị bằng tiếng Việt tự nhiên, dễ hiểu (chỉ giữ mã đơn hàng `TC-...`, kích cỡ `S–XXL`, hoặc tên riêng thương hiệu như `VNPay`, `MoMo`, `GHN`).
2. **Ẩn toàn bộ thuật ngữ kỹ thuật nội bộ:** Không hiển thị tên phân hệ (`P1`, `P2`, `P3`, `P4`), mã chức năng (`UC-...`, `FR-...`), mã trạng thái HTTP (`200`, `403`, `409`), tên sự kiện hệ thống, tiêu đề kỹ thuật (`HMAC`, `SHA-256`, `Signed URL`, `Timeout`, `No-op`) lên giao diện người dùng — chỉ chuyển hóa thành **thông điệp hành động dễ hiểu** cho người vận hành và khách hàng.
3. **Nhất quán giữa 3 nguồn & tài liệu hệ thống:** Dù giao diện trình bày bằng tiếng Việt thân thiện, mọi bước chuyển trạng thái, nút hành động, điều kiện ràng buộc (ví dụ: khóa OTP 15 phút, hạn 7 ngày tạm giữ, đối soát trước khi đổi xưởng, checklist 5 tiêu chí SHTT) đều ánh xạ 1–1 về mô hình dữ liệu 35 bảng và luồng nghiệp vụ chuẩn của đồ án.
