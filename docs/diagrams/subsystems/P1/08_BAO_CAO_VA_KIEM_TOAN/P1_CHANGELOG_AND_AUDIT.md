# BÁO CÁO ĐỐI CHIẾU SỬA LỖI & KIỂM TOÁN TOÀN DIỆN PHÂN HỆ P1

**Dự án:** TeeCraft – Hệ thống TMĐT B2C Print-on-Demand (Build từ đầu, Layered Architecture + Modular Monolith)  
**Phân hệ:** P1 – Thư viện & Xuất bản mẫu thiết kế (`D – Designer / Creative`)  
**Tham chiếu đối soát:** Biên bản chốt điểm chung `18/11/2026`, Outline Báo cáo Đồ án (Build), và thư mục `P3_DELIVERABLES/`.

---

## 1. Bảng đối chiếu sửa triệt để các lỗi từ bài P1 cũ

| STT | Lỗi / Thiếu sót ở bài P1 cũ | Đã khắc phục dứt điểm trong `P1_DELIVERABLES/` |
| :---: | :--- | :--- |
| 1 | Mất toàn bộ file nguồn chỉnh sửa (`.drawio` / `.bpmn`), chỉ còn ảnh rời và ảnh trong `.docx` | Đã tách lưu nguyên trạng 5 ảnh rời + 7 ảnh nhúng `.docx` vào `00_ORIGINAL_IMAGES_EXTRACTED/`; tái dựng 100% vector mới gồm **5 file `.drawio` + 1 file `.bpmn`** (0 nhúng ảnh giả) và xuất ảnh `.png` 1:1. |
| 2 | Lấn ranh giới DB sang P2 (`products`, `product_variants` gộp vào P1 thành 10 bảng) và lệch kiểu khóa `BIGINT` với `UUID` của P3 | Cắt bỏ hoàn toàn `products`, `product_variants` khỏi sở hữu P1; chuẩn hóa **đúng 8 bảng độc quyền P1** dùng khóa chính `UUID` khớp 100% FK `design_versions(version_id)` của `P3_DELIVERABLES/07_DATABASE/p3_db_migration.sql`. |
| 3 | Sai tên trạng thái `TakeDown` (thiếu `n`) và thiếu trạng thái kết thúc / nhánh hậu kiểm `TakenDown` ở BPMN | Chuẩn hóa đúng **6 trạng thái** `Draft`, `Submitted`, `UnderReview`, `Published`, `Rejected`, `TakenDown` xuyên suốt 6 sơ đồ, FR/NFR, UC, SQL và Word; bổ sung luồng nhận `design.takedown` từ P3 ở BPMN, Sequence, State Machine. |
| 4 | Lệch thứ tự bước giữa BPMN với Sequence/UC-D02 và thiếu bước chọn phôi/xoay/tọa độ mockup | Đồng nhất luồng **Upload Wizard 3 bước (`NFR-11`)**: Upload & Validate (`PNG/SVG ≤ 20MB, ≥ 2400×2400px, ≥ 300DPI, SHA-256`) → Mockup Convert (`offset_x, offset_y, scale, rotation_deg, color, placement`, `< 3s`) → Nhập `base_price`, `license` & Gửi duyệt P3. |
| 5 | Thiếu `base_price` trong `designs`, thiếu thông số tọa độ/xoay trong `mockups`, thiếu `FR-D-07` (import ~500 mẫu) ở sơ đồ | Bổ sung `base_price` vào `designs`, `offset_x/offset_y/rotation_deg/is_primary` vào `mockups`, và bổ sung tác nhân `Admin` + Use Case `Import dữ liệu seed ~500 mẫu (FR-D-07)` vào Use Case & Class Diagram. |
| 6 | Sequence diagram cũ bị cắt cụt góc dưới phải, thiếu nhánh `Rejected → v2`; ảnh sơ đồ cũ có màu & định dạng `.jpg` | Tái dựng Sequence S1 gọn 6 Lifeline với đầy đủ 3 nhánh P3 (`Approved`, `Rejected → uploadNewVersion(v2)`, `design.takedown`); chuẩn hóa 6/6 ảnh `.png` **trắng đen tuyệt đối (`non_bw = 0`)**, 0 cắt hộp, 0 đè nhãn. |
| 7 | Bảng Benchmark cũ thiếu URL đầy đủ, ngày truy cập và chưa tách rõ `[PHASE 2]` | Bổ sung URL chính thức + ngày truy cập `02/12/2026` cho Printify, Redbubble, Printful; tách bạch `[PHASE 2]` (`UC-C09`, `Counter-Notice`) khỏi luồng MVP Core P1. |

---

## 2. Kết quả Kiểm toán 8 hạng mục (`audit_p1_final.py`)

| STT | Hạng mục kiểm toán | Kết quả | Chi tiết định lượng |
| :---: | :--- | :---: | :--- |
| 1 | 1. Cấu trúc gọn chuẩn & Word tổng hợp | **PASS** | Missing=0, Redundant=0, InlineShapes=6/6, Landscape=True |
| 2 | 2. Tách ảnh gốc & Khôi phục 100% vector | **PASS** | Ảnh rời=5/5, Ảnh docx=7/7, Embedded/ColorLeak=0 |
| 3 | 3. Khớp từ điển 6 trạng thái Design | **PASS** | Missing=0, Typo 'TakeDown'=0 |
| 4 | 4. Ranh giới 8 bảng DB & Khớp P3 (UUID/Events) | **PASS** | Tables=8/8, Forbidden=0, P3_FK_Match=True, Events=True |
| 5 | 5. Mã FR/NFR/UC, KPI 400–600 & nhãn [PHASE 2] | **PASS** | FR=True, NFR=True, UC=True, PHASE2=True, KPI=True |
| 6 | 6. Quét sạch từ khóa cấm & lỗi kế thừa cũ | **PASS** | Hits=0 ([]) |
| 7 | 7. Kiểm tra hình học 6/6 sơ đồ (verify_p1_layout) | **PASS** | TotalErrors=0 |
| 8 | 8. Kiểm định Pillow 6/6 PNG & Bảo toàn P1/ gốc | **PASS** | PNG_Pass=6/6, P1_Orig_Files=6/6 |

---

## 3. Kiểm định định lượng 6 ảnh `.png` xuất 1:1 (Pillow)

| Tệp ảnh | Độ phân giải | `non_bw` | 4 góc `#FFFFFF` | Tỷ lệ mực |
| :--- | :---: | :---: | :---: | :---: |
| `02_USE_CASE\p1_uc_diagram.png` | 4407x2924 | `0` | PASS | 0.0362 |
| `03_BPMN\p1_bpmn_designer_publish.png` | 7105x3055 | `0` | PASS | 0.0276 |
| `04_CLASS_DIAGRAM\p1_class_p1.png` | 4783x3195 | `0` | PASS | 0.0441 |
| `05_SEQUENCE_DIAGRAM\p1_seq_s1_upload_mockup_submit.png` | 4657x4570 | `0` | PASS | 0.0302 |
| `06_STATE_MACHINE\p1_sm_design.png` | 5307x1362 | `0` | PASS | 0.0373 |
| `07_DATABASE\p1_erd_8_tables.png` | 6108x2478 | `0` | PASS | 0.0402 |

**KẾT LUẬN TỔNG THỂ:** **PASS 8/8 (ĐẠT CHUẨN HOÀN TOÀN)**
