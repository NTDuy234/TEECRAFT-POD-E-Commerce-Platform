# BÁO CÁO KIỂM TOÁN CHÉO TOÀN HỆ THỐNG TEECRAFT (P1 – P2 – P3 – P4)

- **Thời điểm kiểm toán:** 2026-12-04 22:59:15
- **Nguồn chân lý ưu tiên:** (1) Biên bản chốt điểm chung `18/11/2026` → (2) Outline Báo cáo bản Build → (3) `project-rubric.md` & `project-template.md` → (4) Bài làm P1–P4.
- **Kiến trúc thống nhất:** Build từ đầu (`Layered Architecture + Modular Monolith`), KPI `400–600 đơn / 3 tháng đầu`, 32 bảng PostgreSQL (UUID PK/FK).

## 1. Kiểm kê Workspace & Tình trạng file nguồn sơ đồ (Bước 1.1)

| Phân hệ | Sinh viên (MSSV) | Thư mục gốc | Tình trạng nguồn vector gốc (`.drawio`/`.bpmn`) | Ghi chú kiểm kê |
|:---:|:---|:---|:---|:---|
| **P1** | Nguyễn Thị Thùy (`24521754`) | `P1_DELIVERABLES/` | Đủ 5 `.drawio` + 1 `.bpmn` + 6 `.png` (đã khôi phục từ ảnh cũ trong `00_ORIGINAL_IMAGES_EXTRACTED/`) | Đã chuẩn hóa B&W, UUID, 8 bảng DB |
| **P2** | Lê Minh Đức (`24520317`) | `P2/Minh Đức/` | Có 5 `.drawio` + 1 `.bpmn` trong `P2_MinhDuc_SoDo_UI/diagrams/` (nhưng **có màu xanh `#eef5f1/#263b3a`, dư `.svg`/`.mmd`, `p2_erd` có 11 bảng, SQL dùng `INTEGER` SQLite**) | Cần chuẩn hóa DDL 10 bảng UUID + tái dựng 6 sơ đồ B&W 1:1 + bổ sung hợp đồng P1/P3/P4 |
| **P3** | Nguyễn Tuấn Duy (`24520393`) | `P3_DELIVERABLES/` | Đủ 6 `.drawio` + 1 `.bpmn` + 7 `.png` (đã chỉnh tay & kiểm toán PASS) | **Bảo toàn 100% file gốc**, chỉ thêm `P3_INTERFACE_CONTRACT_SYNC.md` |
| **P4** | Nguyễn Đức Duy (`24520385`) | `P4/Đức Duy/NguyenDucDuy_P4/` | Đủ 8 `.drawio` + 1 `.bpmn` + 9 `.png` (trắng đen `color_px=0`, 7 bảng UUID) | Ảnh PNG cũ hơi nhỏ (~1820px), đã re-export 2.5x + đồng bộ `[PHASE 2]`, KPI, `IOrderAfterSalesPort` |

## 2. Kết quả Kiểm toán Chéo trên 7 Trục (Trước vs Sau Chuẩn hóa)

### 2.1. Hiện trạng GỐC trước khi chuẩn hóa (`PRE-SYNC`)

| Phân hệ | Bảng DB (SQL) | PK/FK | Lỗi từ khóa cấm | Thiếu trạng thái chuẩn | Thiếu `[PHASE 2]` / KPI | Hợp đồng & Sơ đồ |
|:---:|:---:|:---:|:---:|:---:|:---:|:---|
| **P1** | 8/8 (extra=[]) | `designer_profile_id:UUID` | 0 | 0 () | P2=True / KPI=True | PNG_Fail=0 |
| **P2** | 11/10 (extra=['order_events']) | `id:INTEGER` | 0 | 0 () | P2=False / KPI=True | PNG_Fail=6 |
| **P3** | 7/7 (extra=[]) | `approval_id:UUID` | 0 | 0 () | P2=True / KPI=False | PNG_Fail=0 |
| **P4** | 7/7 (extra=[]) | `shipment_id:UUID` | 0 | 0 () | P2=False / KPI=False | PNG_Fail=0 |

**Chi tiết lỗi phát hiện ở bản GỐC (`PRE-SYNC`):**
- **Tổng bảng DB gốc:** 33 bảng (P1=8, P2=`demo/schema.sql` có **11 bảng** gồm `order_events` và thiếu `p2_db_migration.sql` PostgreSQL UUID, P3=7, P4=7 → tổng 33 thay vì 32). Lệch kiểu khóa: P2 dùng `INTEGER`, P1/P3/P4 dùng `UUID`.
- **P2 gốc (`P2/Minh Đức/`):** Thiếu hợp đồng `OrderProductionStatusPort`, `IPaymentRefundPort`, `IOrderAfterSalesPort`, `shipping_address_ref`, `order_code`, `REVOKE_ORDER`/`409`, `TakenDown`; chưa gắn nhãn `[PHASE 2]` cho `UC-C09`/`FR-C-11`; 6 sơ đồ có màu (`color_px > 1.2M` mỗi ảnh) và còn dư file `.svg`/`.mmd`; thiếu mục `NFR-08`, `NFR-11` trong bảng yêu cầu.
- **P3 gốc (`P3_DELIVERABLES/`):** Thiếu nhắc tường minh `shipping_address_ref` mapping tới `orders.shipping_address_snapshot`, `IPaymentRefundPort` và KPI `400–600 đơn` trong tài liệu P3 (sơ đồ và SQL đã chuẩn).
- **P4 gốc (`P4/Đức Duy/`):** Thiếu nhãn `[PHASE 2]` tường minh, thiếu KPI `400–600 đơn`, thiếu tên Port `IOrderAfterSalesPort` (mới ghi chung chung cập nhật `Order`), chưa có `P4_SYNC_ADDENDUM.md`, và 9 ảnh PNG xuất ở tỷ lệ thấp (`1820px` so với `4200–7500px` của P1/P3).
- **P1 gốc (`P1_DELIVERABLES/`):** Đã đạt chuẩn 8/8 ở kiểm toán cục bộ, chỉ cần bổ sung `P1_SYNC_ADDENDUM.md` để khóa hợp đồng 2 chiều `Design.Published` & `design.takedown` với P2/P3.

### 2.2. Kết quả SAU Chuẩn hóa (`TEECRAFT_FINAL_PACKAGE/01_SUBSYSTEMS_SYNCED/`)

| Phân hệ | Bảng DB (SQL) | PK/FK | Lỗi từ khóa cấm | Thiếu trạng thái | `[PHASE 2]` & KPI | Sơ đồ B&W & PNG Pass |
|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| **P1** | **8/8** (extra=0) | `designer_profile_id:UUID` | **0** | **0** | P2=True / KPI=True | **12/12** |
| **P2** | **10/10** (extra=0) | `role_id:UUID` | **0** | **0** | P2=True / KPI=True | **12/12** |
| **P3** | **7/7** (extra=0) | `approval_id:UUID` | **0** | **0** | P2=True / KPI=True | **14/14** |
| **P4** | **7/7** (extra=0) | `shipment_id:UUID` | **0** | **0** | P2=True / KPI=True | **18/18** |

## 3. Đối soát Ranh giới 32 Bảng CSDL & Khóa ngoại Chéo (Trục 4)

- **Tổng số bảng:** **32 / 32** (Trùng lặp: `[]`).
- **Thứ tự Migration không lỗi FK:** `1. Identity P2 (roles, users, addresses)` → `2. Catalog P1 (8 bảng)` → `3. Storefront/Order/Payment P2 (7 bảng còn lại)` → `4. Moderation/Production P3 (7 bảng)` → `5. Logistics/After-sales P4 (7 bảng)`.

| Phân hệ | Số bảng | Danh sách bảng sở hữu độc quyền | Khóa ngoại liên phân hệ (100% UUID) |
|:---:|:---:|:---|:---|
| **P1** | 8 | `designer_profiles, categories, tags, blank_products, designs, design_tags, design_versions, mockups` | PASS (`missing=[]`, `extra=[]`) |
| **P2** | 10 | `roles, users, addresses, products, product_variants, carts, cart_items, orders, order_items, payments` | PASS (`missing=[]`, `extra=[]`) |
| **P3** | 7 | `approvals, approval_logs, partners, production_orders, production_items, production_status_history, webhook_logs` | PASS (`missing=[]`, `extra=[]`) |
| **P4** | 7 | `shipments, tracking_history, tracking_requests, return_requests, return_evidences, refunds, notifications` | PASS (`missing=[]`, `extra=[]`) |

## 4. Đối soát 4 Hợp đồng Giao tiếp Liên Phân hệ (Trục 3)

| Hợp đồng | Nội dung kiểm chứng | Trạng thái |
|:---|:---|:---:|
| `C1_P1_P3_Moderation` | Khớp tên sự kiện, Port, trường dữ liệu (`shipping_address_ref`, `order_code`, `design_version_id`), mã lỗi `409` & quy tắc quyền ghi | **PASS** |
| `C2_P1_P2_Catalog` | Khớp tên sự kiện, Port, trường dữ liệu (`shipping_address_ref`, `order_code`, `design_version_id`), mã lỗi `409` & quy tắc quyền ghi | **PASS** |
| `C3_P2_P3_Order_Revoke` | Khớp tên sự kiện, Port, trường dữ liệu (`shipping_address_ref`, `order_code`, `design_version_id`), mã lỗi `409` & quy tắc quyền ghi | **PASS** |
| `C4_P3_P4_P2_AfterSales` | Khớp tên sự kiện, Port, trường dữ liệu (`shipping_address_ref`, `order_code`, `design_version_id`), mã lỗi `409` & quy tắc quyền ghi | **PASS** |

## 5. Ma trận Truy xuất Mã định danh toàn Hệ thống (Trục 5)

- **P1:** FR=`['FR-D-01', 'FR-D-02', 'FR-D-03', 'FR-D-04', 'FR-D-05', 'FR-D-06', 'FR-D-07']` | NFR=`['NFR-01', 'NFR-02', 'NFR-06', 'NFR-07', 'NFR-11']` | UC=`['UC-C03', 'UC-C09', 'UC-D01', 'UC-D02', 'UC-D03', 'UC-D04', 'UC-D05']`
- **P2:** FR=`['FR-C-01', 'FR-C-02', 'FR-C-03', 'FR-C-04', 'FR-C-05', 'FR-C-06', 'FR-C-07', 'FR-C-11', 'FR-F-02', 'FR-F-03', 'FR-F-12']` | NFR=`['NFR-01', 'NFR-06', 'NFR-07', 'NFR-08', 'NFR-09', 'NFR-11']` | UC=`['UC-C01', 'UC-C02', 'UC-C03', 'UC-C04', 'UC-C05', 'UC-C06', 'UC-C09', 'UC-F01', 'UC-F02', 'UC-F07']`
- **P3:** FR=`['FR-F-01', 'FR-F-02', 'FR-F-03', 'FR-F-04', 'FR-F-05', 'FR-F-06', 'FR-F-07', 'FR-F-08', 'FR-F-09', 'FR-F-10', 'FR-F-11', 'FR-F-12']` | NFR=`['NFR-02', 'NFR-03', 'NFR-07', 'NFR-10', 'NFR-P3-01', 'NFR-P3-02']` | UC=`['UC-C07', 'UC-C09', 'UC-F01', 'UC-F02', 'UC-F03', 'UC-F04', 'UC-F05', 'UC-F06', 'UC-F07', 'UC-F08']`
- **P4:** FR=`['FR-C-06', 'FR-C-08', 'FR-C-09', 'FR-C-10', 'FR-F-08', 'FR-F-10']` | NFR=`['NFR-02', 'NFR-04', 'NFR-05', 'NFR-07', 'NFR-08', 'NFR-09', 'NFR-10', 'NFR-P3-01', 'NFR-P4-01', 'NFR-P4-02']` | UC=`['UC-C06', 'UC-C07', 'UC-C08', 'UC-C09', 'UC-F04', 'UC-F05', 'UC-F06']`

## 6. Kiểm định Hình học, Trắng Đen & Độ phân giải 28 Sơ đồ (`01_SUBSYSTEMS_SYNCED`)

| Loại | Tệp | Kết quả | Chi tiết |
|:---:|:---|:---:|:---|
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P1\02_USE_CASE\p1_uc_diagram.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P1\02_USE_CASE\p1_uc_diagram.png` | **PASS** | 4407x2924 (ratio=1.51), color_px=0, white_corners=True, ink=0.0322 |
| `bpmn` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P1\03_BPMN\p1_bpmn_designer_publish.bpmn` | **PASS** | bioc_colors=0 |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P1\03_BPMN\p1_bpmn_designer_publish.png` | **PASS** | 7105x3055 (ratio=2.33), color_px=0, white_corners=True, ink=0.0265 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P1\04_CLASS_DIAGRAM\p1_class_p1.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P1\04_CLASS_DIAGRAM\p1_class_p1.png` | **PASS** | 4783x3195 (ratio=1.50), color_px=0, white_corners=True, ink=0.0391 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P1\05_SEQUENCE_DIAGRAM\p1_seq_s1_upload_mockup_submit.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P1\05_SEQUENCE_DIAGRAM\p1_seq_s1_upload_mockup_submit.png` | **PASS** | 4657x4570 (ratio=1.02), color_px=0, white_corners=True, ink=0.0270 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P1\06_STATE_MACHINE\p1_sm_design.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P1\06_STATE_MACHINE\p1_sm_design.png` | **PASS** | 5307x1362 (ratio=3.90), color_px=0, white_corners=True, ink=0.0343 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P1\07_DATABASE\p1_erd_8_tables.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P1\07_DATABASE\p1_erd_8_tables.png` | **PASS** | 6108x2478 (ratio=2.46), color_px=0, white_corners=True, ink=0.0353 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P2\02_USE_CASE\p2_uc_diagram.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P2\02_USE_CASE\p2_uc_diagram.png` | **PASS** | 3675x2411 (ratio=1.52), color_px=0, white_corners=True, ink=0.0483 |
| `bpmn` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P2\03_BPMN\p2_bpmn_checkout.bpmn` | **PASS** | bioc_colors=0 |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P2\03_BPMN\p2_bpmn_checkout.png` | **PASS** | 4505x2205 (ratio=2.04), color_px=0, white_corners=True, ink=0.0407 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P2\04_CLASS_DIAGRAM\p2_class_p2.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P2\04_CLASS_DIAGRAM\p2_class_p2.png` | **PASS** | 4609x2411 (ratio=1.91), color_px=0, white_corners=True, ink=0.0611 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P2\05_SEQUENCE_DIAGRAM\p2_seq_s2_checkout_payment.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P2\05_SEQUENCE_DIAGRAM\p2_seq_s2_checkout_payment.png` | **PASS** | 4521x3662 (ratio=1.23), color_px=0, white_corners=True, ink=0.0362 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P2\06_STATE_MACHINE\p2_sm_order.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P2\06_STATE_MACHINE\p2_sm_order.png` | **PASS** | 4307x2269 (ratio=1.90), color_px=0, white_corners=True, ink=0.0501 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P2\07_DATABASE\p2_erd_10_tables.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P2\07_DATABASE\p2_erd_10_tables.png` | **PASS** | 4457x2299 (ratio=1.94), color_px=0, white_corners=True, ink=0.0573 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P3\02_USE_CASE\p3_uc_diagram.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P3\02_USE_CASE\p3_uc_diagram.png` | **PASS** | 4237x2937 (ratio=1.44), color_px=0, white_corners=True, ink=0.0376 |
| `bpmn` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P3\03_BPMN\p3_bpmn_webhook.bpmn` | **PASS** | bioc_colors=0 |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P3\03_BPMN\p3_bpmn_webhook.png` | **PASS** | 7055x3580 (ratio=1.97), color_px=0, white_corners=True, ink=0.0282 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P3\04_CLASS_DIAGRAM\p3_class_p3.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P3\04_CLASS_DIAGRAM\p3_class_p3.png` | **PASS** | 7550x3148 (ratio=2.40), color_px=0, white_corners=True, ink=0.0281 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P3\05_SEQUENCE_DIAGRAM\p3_seq_s3_approve_webhook.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P3\05_SEQUENCE_DIAGRAM\p3_seq_s3_approve_webhook.png` | **PASS** | 4657x4920 (ratio=0.95), color_px=0, white_corners=True, ink=0.0251 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P3\05_SEQUENCE_DIAGRAM\p3_seq_s4_revoke_takedown.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P3\05_SEQUENCE_DIAGRAM\p3_seq_s4_revoke_takedown.png` | **PASS** | 4807x4670 (ratio=1.03), color_px=0, white_corners=True, ink=0.0259 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P3\06_STATE_MACHINE\p3_sm_production_order.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P3\06_STATE_MACHINE\p3_sm_production_order.png` | **PASS** | 5457x2155 (ratio=2.53), color_px=0, white_corners=True, ink=0.0273 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P3\07_DATABASE\p3_erd_7_tables.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P3\07_DATABASE\p3_erd_7_tables.png` | **PASS** | 6263x3130 (ratio=2.00), color_px=0, white_corners=True, ink=0.0307 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P4\02_USE_CASE\p4_uc_diagram.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P4\02_USE_CASE\p4_uc_diagram.png` | **PASS** | 4512x3094 (ratio=1.46), color_px=0, white_corners=True, ink=0.0408 |
| `bpmn` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P4\03_BPMN\p4_bpmn_aftersales.bpmn` | **PASS** | bioc_colors=0 |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P4\03_BPMN\p4_bpmn_aftersales.png` | **PASS** | 10305x3580 (ratio=2.88), color_px=0, white_corners=True, ink=0.0262 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P4\04_CLASS_DIAGRAM\p4_class_p4.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P4\04_CLASS_DIAGRAM\p4_class_p4.png` | **PASS** | 7608x3262 (ratio=2.33), color_px=0, white_corners=True, ink=0.0361 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P4\05_SEQUENCE_DIAGRAM\p4_seq_s5_track_otp.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P4\05_SEQUENCE_DIAGRAM\p4_seq_s5_track_otp.png` | **PASS** | 4807x4420 (ratio=1.09), color_px=0, white_corners=True, ink=0.0289 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P4\05_SEQUENCE_DIAGRAM\p4_seq_s6_return_refund.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P4\05_SEQUENCE_DIAGRAM\p4_seq_s6_return_refund.png` | **PASS** | 4807x4545 (ratio=1.06), color_px=0, white_corners=True, ink=0.0283 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P4\05_SEQUENCE_DIAGRAM\p4_seq_s7_shipment_cancel.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P4\05_SEQUENCE_DIAGRAM\p4_seq_s7_shipment_cancel.png` | **PASS** | 4807x4070 (ratio=1.18), color_px=0, white_corners=True, ink=0.0318 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P4\06_STATE_MACHINE\p4_sm_return_request.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P4\06_STATE_MACHINE\p4_sm_return_request.png` | **PASS** | 5607x2745 (ratio=2.04), color_px=0, white_corners=True, ink=0.0353 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P4\06_STATE_MACHINE\p4_sm_shipment_tracking.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P4\06_STATE_MACHINE\p4_sm_shipment_tracking.png` | **PASS** | 5607x2745 (ratio=2.04), color_px=0, white_corners=True, ink=0.0331 |
| `drawio` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P4\07_DATABASE\p4_erd_7_tables.drawio` | **PASS** | non_bw_styles=[] |
| `png` | `TEECRAFT_FINAL_PACKAGE\01_SUBSYSTEMS_SYNCED\P4\07_DATABASE\p4_erd_7_tables.png` | **PASS** | 6608x3262 (ratio=2.03), color_px=0, white_corners=True, ink=0.0342 |

## 7. Đánh giá Độ phủ Rubric EC312 (100 điểm) & Bảo toàn File gốc (SHA-256)

| Tiêu chí Rubric | Tỷ lệ | Tình trạng sau Lượt 1 | Việc còn lại ở Lượt 2 / Ghi chú |
|:---|:---:|:---|:---|
| 1. Phân tích yêu cầu | 15% | FR/NFR, UC tổng thể, 4+ đặc tả 8 mục, Benchmark 4 đối thủ đã đồng bộ | P2 `P2_MinhDuc_KhaoSat.xlsx` đã có 10 câu hỏi, **chờ thu thập >=30 phản hồi thực tế** (không bịa số liệu) |
| 2. Thiết kế hệ thống | 25% | BPMN ×4, Use Case ×4, Class ×4 (13–14 lớp/phân hệ), Sequence ×7, State Machine ×5 đều 100% B&W 2.5x | Lượt 2: Hợp nhất sơ đồ tổng thể (Use Case tổng thể, Layered/Deployment Architecture) |
| 3. UI/UX Design | 10% | P1/P2/P3/P4 đã có benchmark & danh sách màn hình | Bước Figma thực hiện sau khi duyệt Lượt 1 & Lượt 2 |
| 4. Cơ sở dữ liệu | 10% | 32 bảng 3NF khớp 100% UUID PK/FK + triggers append-only | Lượt 2: Xuất ERD tổng 32 bảng & 5 truy vấn nghiệp vụ minh chứng |
| 5. Demo / Prototype | 20% | P2 có demo HTTP/SQLite (`14 tests`), có `teecraft-web-app` | Ngoài phạm vi Lượt 1 (không viết code) |
| 6. Tài liệu & Báo cáo | 10% | Chuẩn hóa đồng bộ từng phân hệ | Lượt 2: Đóng gói Báo cáo tổng hợp Word/Markdown toàn nhóm theo `project-template.md` |
| 7. Sáng tạo & Mở rộng | 10% | Đã tách bạch `[PHASE 2]` (`UC-C09`, AI pre-screen, CLIP, RAG, RPA) | Lượt 2: Tổng hợp bảng so sánh & đề xuất AI/Mở rộng ở Chương 6 |

### Xác minh toàn vẹn SHA-256 toàn bộ 29 file nguồn gốc (`.drawio`/`.bpmn` trong P1, P2, P3, P4)
- **Kết quả đối chiếu:** **PASS (0 byte thay đổi)**

| Phân hệ | File nguồn gốc | Kích thước (bytes) | SHA-256 (12 ký tự đầu) |
|:---:|:---|---:|:---|
| **P1** | `P1_DELIVERABLES\02_USE_CASE\p1_uc_diagram.drawio` | 17926 | `f671daa876f6` |
| **P1** | `P1_DELIVERABLES\03_BPMN\p1_bpmn_designer_publish.bpmn` | 18673 | `9afd7137268c` |
| **P1** | `P1_DELIVERABLES\04_CLASS_DIAGRAM\p1_class_p1.drawio` | 23373 | `56a87e222121` |
| **P1** | `P1_DELIVERABLES\05_SEQUENCE_DIAGRAM\p1_seq_s1_upload_mockup_submit.drawio` | 21935 | `3c46faab644e` |
| **P1** | `P1_DELIVERABLES\06_STATE_MACHINE\p1_sm_design.drawio` | 10918 | `f73ddb0c5aee` |
| **P1** | `P1_DELIVERABLES\07_DATABASE\p1_erd_8_tables.drawio` | 16331 | `e2b6bc513169` |
| **P2** | `P2\Minh Đức\P2_MinhDuc_SoDo_UI\diagrams\p2_bpmn_checkout.bpmn` | 14246 | `fb5d10b10adc` |
| **P2** | `P2\Minh Đức\P2_MinhDuc_SoDo_UI\diagrams\p2_bpmn_checkout.drawio` | 25213 | `d318daa76e63` |
| **P2** | `P2\Minh Đức\P2_MinhDuc_SoDo_UI\diagrams\p2_class_order.drawio` | 13643 | `001c1ecad826` |
| **P2** | `P2\Minh Đức\P2_MinhDuc_SoDo_UI\diagrams\p2_erd.drawio` | 15580 | `879b79dc6fb9` |
| **P2** | `P2\Minh Đức\P2_MinhDuc_SoDo_UI\diagrams\p2_sequence_s2.drawio` | 16428 | `da3a9cfb0aed` |
| **P2** | `P2\Minh Đức\P2_MinhDuc_SoDo_UI\diagrams\p2_state_order.drawio` | 16559 | `1e521860acba` |
| **P2** | `P2\Minh Đức\P2_MinhDuc_SoDo_UI\diagrams\p2_usecase.drawio` | 11643 | `ed2222e70a84` |
| **P3** | `P3_DELIVERABLES\02_USE_CASE\p3_uc_diagram.drawio` | 22358 | `d58577925fde` |
| **P3** | `P3_DELIVERABLES\03_BPMN\p3_bpmn_webhook.bpmn` | 27516 | `ec1419b4b227` |
| **P3** | `P3_DELIVERABLES\04_CLASS_DIAGRAM\p3_class_p3.drawio` | 20103 | `2461cb5b7989` |
| **P3** | `P3_DELIVERABLES\05_SEQUENCE_DIAGRAM\p3_seq_s3_approve_webhook.drawio` | 23514 | `44a5771e12f8` |
| **P3** | `P3_DELIVERABLES\05_SEQUENCE_DIAGRAM\p3_seq_s4_revoke_takedown.drawio` | 20911 | `dbc7d9e9589e` |
| **P3** | `P3_DELIVERABLES\06_STATE_MACHINE\p3_sm_production_order.drawio` | 19955 | `f06b9a7bff1f` |
| **P3** | `P3_DELIVERABLES\07_DATABASE\p3_erd_7_tables.drawio` | 20399 | `97479a893b55` |
| **P4** | `P4\Đức Duy\NguyenDucDuy_P4\02_USE_CASE\p4_uc_diagram.drawio` | 23254 | `d3a5cc50406d` |
| **P4** | `P4\Đức Duy\NguyenDucDuy_P4\03_BPMN\p4_bpmn_aftersales.bpmn` | 37122 | `002f0542b166` |
| **P4** | `P4\Đức Duy\NguyenDucDuy_P4\04_CLASS_DIAGRAM\p4_class_p4.drawio` | 23294 | `f8d400d382ce` |
| **P4** | `P4\Đức Duy\NguyenDucDuy_P4\05_SEQUENCE_DIAGRAM\p4_seq_s5_track_otp.drawio` | 22876 | `0225024b0339` |
| **P4** | `P4\Đức Duy\NguyenDucDuy_P4\05_SEQUENCE_DIAGRAM\p4_seq_s6_return_refund.drawio` | 23536 | `4f3ce905bc89` |
| **P4** | `P4\Đức Duy\NguyenDucDuy_P4\05_SEQUENCE_DIAGRAM\p4_seq_s7_shipment_cancel.drawio` | 21928 | `ca5ca2ca46ae` |
| **P4** | `P4\Đức Duy\NguyenDucDuy_P4\06_STATE_MACHINE\p4_sm_return_request.drawio` | 18692 | `20f70e26b7c2` |
| **P4** | `P4\Đức Duy\NguyenDucDuy_P4\06_STATE_MACHINE\p4_sm_shipment_tracking.drawio` | 17936 | `e6cf5eb4b8af` |
| **P4** | `P4\Đức Duy\NguyenDucDuy_P4\07_DATABASE\p4_erd_7_tables.drawio` | 19915 | `fc9f4011f58a` |