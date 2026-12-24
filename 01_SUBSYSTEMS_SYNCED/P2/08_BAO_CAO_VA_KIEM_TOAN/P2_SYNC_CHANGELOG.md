# BÁO CÁO CHUẨN HÓA & ĐỒNG BỘ PHÂN HỆ P2 (STOREFRONT, ORDER & PAYMENT)

**Phân hệ:** P2 – Mua hàng & Thanh toán (`C – Customer Storefront` + `Identity / RBAC`)  
**Sinh viên phụ trách:** Lê Minh Đức (MSSV: 24520317) | **Tham chiếu đối soát:** Biên bản `18/11/2026`, Outline Build, `P1_DELIVERABLES/`, `P3_DELIVERABLES/`, `P4/`.

---

## 1. Các lỗi lệch pha ở bản P2 gốc đã được khắc phục triệt để

| STT | Lỗi / Thiếu sót ở bài P2 gốc (`P2/Minh Đức/`) | Đã khắc phục trong `01_SUBSYSTEMS_SYNCED/P2/` |
|:---:|:---|:---|
| 1 | Chỉ có `demo/schema.sql` dùng `SQLite INTEGER` và gộp 12 bảng (dư `order_events`, thiếu `UUID` nên lệch FK với P1/P3/P4) | Xây dựng `07_DATABASE/p2_db_migration.sql` chuẩn PostgreSQL **đúng 10 bảng sở hữu P2** (`roles`, `users`, `addresses`, `products`, `product_variants`, `carts`, `cart_items`, `orders`, `order_items`, `payments`) dùng **100% `UUID` PK/FK** khớp P1/P3/P4; tách `order_events` ra ghi chú kỹ thuật Outbox. |
| 2 | Thiếu các trường & cổng bàn giao liên phân hệ (`shipping_address_ref`, `order_code`, `OrderProductionStatusPort`, `IOrderAfterSalesPort`, `IPaymentRefundPort`, `TakenDown`, `REVOKE_ORDER`/`409`) | Đồng bộ 100% 4 hợp đồng liên phân hệ trên cả `p2_fr_nfr_unified.md`, `p2_uc_specifications.md`, `p2_db_migration.sql` và 6 sơ đồ vector. |
| 3 | Chưa gắn nhãn `[PHASE 2]` cho `UC-C09` / `FR-C-11` (khách tự upload artwork) | Tách bạch `MVP Core` (mẫu `Published` + auto-approve `actor=SYSTEM`) với **`[PHASE 2]`** (`UC-C09` / `FR-C-11` → `PendingApproval`) trên toàn bộ tài liệu & sơ đồ P2. |
| 4 | Thiếu bảng đặc tả `NFR-08` (NĐ 13/2023) & `NFR-11` (UI mobile-first `<=3` bước); thiếu chuẩn bảng đặc tả 8 mục cho `UC-C05` | Bổ sung đầy đủ `NFR-06, 07, 08, 09, 11` và chuẩn hóa đặc tả 8 mục cho `UC-C05` theo đúng `project-template.md`. |
| 5 | 6 sơ đồ gốc có màu xanh (`color_px > 1.2M`), dư file `.svg`/`.mmd`, `p2_erd` vẽ 11 bảng, `p2_class` chỉ có 7 lớp | Tái dựng 100% **5 file `.drawio` + 1 file `.bpmn`** theo chuẩn **trắng đen tuyệt đối (`#FFFFFF`/`#000000`, `color_px = 0`)**: `p2_uc_diagram`, `p2_bpmn_checkout`, `p2_class_p2` (14 lớp & Port), `p2_seq_s2_checkout_payment` (6 Lifeline), `p2_sm_order` (11 trạng thái Order + 5 trạng thái Payment), `p2_erd_10_tables` (đúng 10 bảng UUID). |
| 6 | Khảo sát Gen Z (`P2_MinhDuc_KhaoSat.xlsx`) | Giữ nguyên trung thực hiện trạng: đã hoàn thiện bảng hỏi 10 câu và khung tổng hợp 4 biểu đồ, **đang chờ thu thập `>= 30` phản hồi thực tế** (không bịa số liệu). |
