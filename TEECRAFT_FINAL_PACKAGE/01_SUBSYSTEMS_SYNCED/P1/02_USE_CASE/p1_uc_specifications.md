# ĐẶC TẢ USE CASE — PHÂN HỆ P1 (THƯ VIỆN & XUẤT BẢN MẪU THIẾT KẾ)

**Dự án:** TeeCraft – Nền tảng TMĐT B2C Print-on-Demand (Build từ đầu, Layered Architecture + Modular Monolith)  
**Phân hệ:** P1 – Thư viện & Xuất bản mẫu thiết kế (`D – Designer / Creative`)  
**Sinh viên phụ trách:** Nguyễn Thị Thùy (MSSV: 24521754) | **GVHD:** ThS. Trịnh Trọng Tín  
**Ranh giới sở hữu (Biên bản 18/11/2026):** P1 sở hữu độc quyền 8 bảng (`designer_profiles`, `categories`, `tags`, `design_tags`, `designs`, `design_versions`, `mockups`, `blank_products`), sử dụng chung Authentication/RBAC của hệ thống (`users`/`roles`), bàn giao `Design.Published` (kèm `mockup-canvas` read-only) cho P2 và giao tiếp kiểm duyệt hai chiều với P3 (`Approval Request` / `Approval Result` / `design.takedown`).

---

## 1. Bảng danh sách Use Case Phân hệ P1

| Mã UC | Tên Use Case | Tác nhân chính | Quan hệ (`<<include>>` / `<<extend>>`) | Phạm vi | FR / NFR liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UC-D01** | Đăng nhập và quản lý hồ sơ Designer | Designer | Sử dụng RBAC chung (`DESIGNER`) | MVP Core | `FR-D-01`, `NFR-07` |
| **UC-D02** | Tải lên, tạo Mockup và gửi duyệt mẫu thiết kế | Designer, Phân hệ P3, Storage Service, Notification Service | `<<include>>` `UC-D03`, `<<include>>` `UC-D04`; `<<extend>>` Gửi duyệt lại version mới sau `Rejected` | MVP Core | `FR-D-02`, `FR-D-03`, `FR-D-04`, `FR-D-05`, `FR-D-06`, `NFR-01`, `NFR-02`, `NFR-11` |
| **UC-D03** | Kiểm tra kỹ thuật file thiết kế tự động | System (`FileValidator`), Storage Service | Được `<<include>>` bởi `UC-D02` | MVP Core | `FR-D-02`, `FR-D-03`, `NFR-02` |
| **UC-D04** | Tạo và chỉnh sửa Mockup Convert trên phôi áo | Designer, System (`MockupService`) | Được `<<include>>` bởi `UC-D02` | MVP Core | `FR-D-04`, `NFR-01`, `NFR-11` |
| **UC-D05** | Quản lý thư viện mẫu, trạng thái & hậu kiểm `TakenDown` | Designer, Phân hệ P3, Phân hệ P2, Notification Service | Nhận kết quả duyệt (`Published`/`Rejected`) và `design.takedown` từ P3 | MVP Core | `FR-D-05`, `FR-D-06`, `NFR-06`, `NFR-07` |
| **FR-D-07** | *(Tác vụ quản trị hỗ trợ)* Import dữ liệu mẫu seed (~500 mẫu) | Admin, Storage Service | Import CSV/JSON + kiểm tra SHA-256 | MVP Core (Seed) | `FR-D-07`, `NFR-06` |
| **UC-C09** | *(Liên kết ngoài phạm vi Designer)* Khách tự upload artwork cấp đơn hàng | Customer (P2), Reviewer (P3) | Không thuộc luồng Designer P1 | `[PHASE 2]` | Ngoài phạm vi MVP P1 |

---

## 2. Ranh giới nghiệp vụ P1 ↔ P3 ↔ P2 & Nguyên tắc phiên bản bất biến

1. **Quy tắc `DesignVersion` bất biến (`NFR-07`):**
   - Mỗi lần Designer upload file gốc hợp lệ (lần đầu hoặc sửa lại sau khi bị `Rejected`), P1 lưu file vào Private Bucket (MinIO/S3) và tạo một bản ghi `design_versions` mới với `version_no` tăng tuần tự (`1, 2, 3...`).
   - Tuyệt đối không ghi đè `file_key` hay `file_hash` của phiên bản cũ để bảo toàn dấu vết kiểm duyệt ở P3 (`approvals.design_version_id`) và lịch sử sản xuất nếu có.
2. **Từ điển 6 trạng thái `DesignStatus` (bắt buộc đúng chính tả):**
   - `Draft` → `Submitted` → `UnderReview` → `Published` | `Rejected` | `TakenDown`.
   - P1 là chủ sở hữu ghi bảng `designs`; P3 ghi quyết định tại `approvals`/`approval_logs` và phát sự kiện sang P1 để P1 cập nhật `designs.status`.
3. **Bàn giao sang P2 Storefront:**
   - Khi đạt `Published`, P1 phát sự kiện `Design.Published` (`design_id`, `version_id`, `mockup_id`, `blank_product_id`, `title`, `base_price`, `tags`, `published_at`) và cung cấp component `mockup-canvas` ở chế độ read-only cho P2 (P2 đồng bộ bản đọc sang `products` / `product_variants` mà không sửa trực tiếp bảng P1).
   - Khi P3 phát hậu kiểm `design.takedown` (`design_id`, `version_id`, `reason_code`, `takedown_at`), P1 chuyển `Design.status = TakenDown` và phát sự kiện cập nhật để P2 ẩn ngay mẫu khỏi catalog (`products.status = TakenDown`, không xóa cứng dữ liệu).

---

## 3. Đặc tả chi tiết Use Case trọng tâm: `UC-D02`

### 3.1. UC-D02: Tải lên, tạo Mockup và gửi duyệt mẫu thiết kế

| Mục | Nội dung đặc tả |
| :--- | :--- |
| **Use Case ID** | `UC-D02` |
| **Use Case Name** | Tải lên, kiểm tra file tự động, tạo Mockup và gửi duyệt mẫu thiết kế |
| **Actors** | **Actor chính:** Designer (đã xác thực với role `DESIGNER`).<br>**Actor phụ:** TeeCraft P1 System (`FileValidator`, `MockupService`, `DesignService`), Storage Service (MinIO/S3 Private Bucket), Phân hệ P3 (IP Moderation Service), Notification Service. |
| **Pre-conditions** | 1. Designer đã đăng nhập thành công (`UC-D01`) và có hồ sơ `designer_profiles` ở trạng thái `ACTIVE`.<br>2. Hệ thống lưu trữ Private Bucket (MinIO/S3) và danh mục phôi áo (`blank_products` trạng thái `ACTIVE`) sẵn sàng hoạt động.<br>3. Nếu là gửi lại sau khi bị từ chối: tồn tại bản ghi `designs` thuộc sở hữu Designer ở trạng thái `Rejected`. |
| **Post-conditions** | **Thành công:**<br>1. File thiết kế gốc được lưu bảo mật tại Private Bucket (`file_key`), cấp quyền đọc qua Signed URL thời hạn 15 phút (`NFR-02`).<br>2. Hệ thống tạo mới `design_versions` (`version_no`, `file_hash` SHA-256 duy nhất) và ít nhất 1 bản ghi `mockups` gắn `blank_product_id` kèm thông số vị trí/tỉ lệ/xoay.<br>3. `designs.status` chuyển thành `Submitted`, cập nhật `current_version_id` và `base_price`.<br>4. P1 phát yêu cầu `Approval Request` (`design_id`, `version_id`, `file_key`, `file_hash`, `dpi`, `metadata`) sang P3 để P3 khởi tạo `approvals.status = Pending`.<br>**Thất bại:**<br>1. Nếu lỗi kiểm tra file: không lưu file vào Private Bucket, không tạo `DesignVersion`, hiển thị mã lỗi cụ thể.<br>2. Nếu lỗi render mockup / thiếu metadata / lỗi gửi P3: giữ mẫu ở trạng thái `Draft` (hoặc giữ nguyên `Rejected`) để Designer sửa, không đánh dấu `Submitted` giả. |
| **Main Flow (Upload Wizard 3 bước – `NFR-11`)** | 1. Designer chọn chức năng **Tạo mẫu thiết kế mới** tại `/designer/upload` (hệ thống hiển thị Upload Wizard 3 bước).<br>2. **Bước 1 – Tải file & Kiểm tra tự động (`<<include>>` `UC-D03`):** Designer chọn file artwork (`PNG` nền trong suốt hoặc `SVG`) và nhập thông tin cơ bản (`title`, `description`, `category_id`, `tags`).<br>3. `FileValidator` kiểm tra tự động 5 tiêu chí: (a) Định dạng `PNG`/`SVG`; (b) Dung lượng `≤ 20 MB`; (c) Kích thước `≥ 2400 × 2400 px` (với PNG) hoặc XML vector hợp lệ (với SVG); (d) Độ phân giải `≥ 300 DPI`; (e) Tính `SHA-256` (`file_hash`) kiểm tra không trùng lặp trong bảng `design_versions`.<br>4. File hợp lệ → `StorageService` tải file gốc lên Private Bucket (`file_key`); `DesignService` tạo `designs` (`status = Draft`) và `design_versions` (`version_no = 1`).<br>5. **Bước 2 – Tạo Mockup Convert (`<<include>>` `UC-D04`):** Designer chọn phôi áo (`BlankProduct`), màu áo, mặt in (`FRONT`/`BACK`), căn chỉnh vị trí (`offset_x`, `offset_y`), tỉ lệ (`scale`) và góc xoay (`rotation_deg`). `MockupService` render xem trước qua `mockup-canvas` dưới 3 giây (`NFR-01`) và lưu bản ghi `mockups`.<br>6. **Bước 3 – Khai báo bản quyền, giá & Gửi duyệt:** Designer nhập giá bán đề xuất (`base_price`), chọn loại bản quyền (`license`), xem lại tóm tắt và nhấn **Gửi duyệt**.<br>7. Hệ thống kiểm tra đầy đủ các trường bắt buộc, cập nhật `designs.status = Submitted`, gửi `Approval Request` sang P3 và thông báo gửi duyệt thành công cho Designer. |
| **Alternate Flow** | • **AF1 – Lưu bản nháp (`Draft`):** Tại Bước 2 hoặc Bước 3, Designer chọn *Lưu nháp*; hệ thống lưu `DesignVersion`, `Mockup` và metadata ở trạng thái `Draft` để chỉnh sửa sau.<br>• **AF2 – Tạo nhiều góc/màu mockup:** Tại Bước 2, Designer có thể tạo thêm mockup cho mặt sau (`BACK`) hoặc màu phôi khác trong cùng `version_id` và đánh dấu 1 mockup chính (`is_primary = true`).<br>• **AF3 – Sửa & Gửi duyệt lại sau `Rejected` (`<<extend>>`):** Khi mẫu ở trạng thái `Rejected`, Designer xem `reason_code` và `reason_detail` từ P3, chọn *Chỉnh sửa & Tạo version mới*. Quy trình thực hiện lại Bước 1–3: hệ thống kiểm tra file, tạo `design_versions` mới (`version_no = n + 1`, không ghi đè bản cũ), tạo `mockups` mới, cập nhật `current_version_id`, chuyển `designs.status = Submitted` và gửi `Approval Request` mới sang P3. |
| **Exception Flow** | • **EF1 – Sai định dạng hoặc file hỏng (`INVALID_FILE_FORMAT`):** File không phải `PNG`/`SVG` hoặc cấu trúc hỏng → dừng ở Bước 1, thông báo định dạng cho phép.<br>• **EF2 – Vượt quá dung lượng (`FILE_TOO_LARGE`):** File `> 20 MB` → từ chối upload, yêu cầu nén hoặc chọn file khác.<br>• **EF3 – Độ phân giải hoặc kích thước thấp (`LOW_PRINT_QUALITY`):** File PNG `< 300 DPI` hoặc `< 2400 × 2400 px` → hiển thị thông số thực tế và ngưỡng tối thiểu, chặn gửi duyệt.<br>• **EF4 – Trùng mã băm SHA-256 (`DUPLICATE_FILE_HASH`):** `file_hash` đã tồn tại trong `design_versions` → báo lỗi trùng artwork, không tạo bản ghi trùng.<br>• **EF5 – Lỗi render Mockup Convert:** Quá thời gian hoặc lỗi xử lý ảnh phôi → giữ `designs.status = Draft`, cho phép thử lại mà không mất file gốc đã upload.<br>• **EF6 – Thiếu metadata, giá bán hoặc khai báo bản quyền:** Chặn nút *Gửi duyệt*, tô sáng trường còn thiếu.<br>• **EF7 – Mất kết nối khi gửi `Approval Request` sang P3:** Không tự chuyển sang trạng thái đã duyệt; giữ `Draft` (hoặc hàng chờ retry nội bộ có cảnh báo) và thông báo cho Designer thử gửi lại. |
| **FR/NFR liên quan** | `FR-D-02`, `FR-D-03`, `FR-D-04`, `FR-D-05`, `FR-D-06`; `NFR-01`, `NFR-02`, `NFR-07`, `NFR-11` |

---

## 4. Tóm tắt đặc tả các Use Case còn lại của P1

| Mã UC | Tóm tắt luồng chính | Ngoại lệ chính |
| :--- | :--- | :--- |
| **UC-D01** | Designer đăng nhập qua Auth/RBAC chung hệ thống (`DESIGNER`), xem/cập nhật `display_name`, `bio` trong `designer_profiles`. | Sai thông tin đăng nhập; tài khoản không có role `DESIGNER` (`HTTP 403`). |
| **UC-D03** | Được gọi bên trong `UC-D02`: kiểm tra định dạng (`PNG`/`SVG`), dung lượng (`≤ 20 MB`), kích thước (`≥ 2400×2400 px`), `DPI ≥ 300`, tính `SHA-256` chống trùng, lưu Private Bucket & cấp Signed URL 15 phút. | Vi phạm bất kỳ tiêu chí nào đều trả mã lỗi cụ thể và chặn lưu; Signed URL quá 15 phút trả `HTTP 403`. |
| **UC-D04** | Được gọi bên trong `UC-D02`: lấy thông số vùng in từ `blank_products`, ghép artwork với `placement`, `color`, `scale`, `offset_x`, `offset_y`, `rotation_deg`, render `< 3s` qua `mockup-canvas` và lưu `mockups`. | Đặt artwork vượt vùng in an toàn (hiển thị cảnh báo căn chỉnh); lỗi render mockup. |
| **UC-D05** | Designer tìm kiếm, lọc thư viện (~500 mẫu, WebP + lazy-load) theo 6 trạng thái (`Draft`, `Submitted`, `UnderReview`, `Published`, `Rejected`, `TakenDown`), xem lịch sử `DesignVersion`, xem lý do từ chối/gỡ mẫu. P1 lắng nghe event từ P3 để cập nhật `UnderReview` / `Published` (đồng bộ P2) / `Rejected` / `TakenDown` (ẩn ngay khỏi P2). | Designer truy cập/sửa mẫu của Designer khác (`HTTP 403`); sửa file của version đang `Submitted`/`UnderReview` bị chặn. |
| **FR-D-07** | Admin chạy công cụ/API import file CSV/JSON ~500 mẫu seed (`source_type = SEED_IMPORT`, lưu `source_url`, `license`, `SHA-256` dedupe, gắn `category`, `tags`, `base_price`, tạo `Mockup`). | Bản ghi thiếu `source_url`/`license` hoặc trùng `file_hash` bị bỏ qua và ghi vào báo cáo import. |
