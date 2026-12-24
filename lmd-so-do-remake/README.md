# lmd-so-do-remake (Chuẩn SmartGear — Toàn bộ 36 sơ đồ TeeCraft)

Thư mục này chứa bản vẽ lại **toàn bộ 36 sơ đồ** của đồ án **TeeCraft — Sàn TMĐT Print-on-Demand (Nhóm 3 — EC312)** theo phong cách đen trắng tối giản của báo cáo mẫu SmartGear, đồng bộ **39 bảng CSDL**, **501 sản phẩm**, và **mã nguồn thật** trong `teecraft-api/src/modules/{p1,p2,p3,p4}/`.

> **Lưu ý an toàn:** Không xóa hay chỉnh sửa bất kỳ file gốc nào có sẵn trên GitHub. Toàn bộ bản remake nằm gọn trong thư mục `lmd-so-do-remake/`.

## Cách mở file
- File `.drawio`: mở bằng **draw.io Desktop** hoặc [app.diagrams.net](https://app.diagrams.net/)
- File `.bpmn`: mở bằng **Camunda Modeler** hoặc [demo.bpmn.io](https://demo.bpmn.io/)

## Danh sách đầy đủ (36 sơ đồ)

### `01_SYSTEM_WIDE/` (4 sơ đồ — Toàn hệ thống)
- `02_teecraft_master_uc.drawio` — Use Case tổng thể (đầy đủ mã UC, tách `UC-C02`/`UC-C03`, cập nhật 501 sản phẩm)
- `03_teecraft_architecture.drawio` — Kiến trúc phân tầng Layered Architecture + Modular Monolith (khớp `teecraft-api/src/modules/`)
- `04_teecraft_erd_overview_clusters.drawio` — ERD tổng quan theo 6 cụm (39 bảng, 71 FK: 41 liên cụm + 30 nội cụm)
- `04_teecraft_erd_39_tables.drawio` — ERD chi tiết toàn hệ thống (đã đồng bộ 39 bảng)

### `02_P3/` (8 sơ đồ — Kiểm duyệt SHTT, Điều phối xưởng in & Webhook — **trọng tâm bảo vệ**)
- `p3_uc_diagram.drawio` — Use Case P3 (`UC-F01`–`UC-F08`, gồm `UC-F01c`)
- `p3_activity_fulfillment.drawio` — Activity Diagram P3 (3 lane dọc)
- `p3_bpmn_webhook.bpmn` — BPMN 2.0 Webhook P3 (20/20 task gắn mã `[UC-Fxx]`)
- `p3_class_p3.drawio` — Class Diagram P3 (`createP3Router`, `P3FulfillmentService`, `PartnerAdapterRegistry`, `TeeCraftCustomAdapter`)
- `p3_seq_s3_approve_webhook.drawio` — Sequence Diagram S3 (duyệt mẫu & webhook)
- `p3_seq_s4_revoke_takedown.drawio` — Sequence Diagram S4 (takedown & thu hồi đơn)
- `p3_sm_production_order.drawio` — State Machine `production_orders`
- `p3_erd_7_tables.drawio` — ERD chi tiết P3 (8 bảng, gồm `factory_revoke_requests` + 4 bảng tham chiếu)

### `03_P1/` (7 sơ đồ — Designer Portal & Catalog)
- `p1_uc_diagram.drawio` — Use Case P1 (`UC-D01`–`UC-D08`, gồm `UC-D02b`, `UC-D05b`)
- `p1_activity_designer.drawio` — Activity Diagram P1 (3 lane dọc)
- `p1_bpmn_designer_publish.bpmn` — BPMN 2.0 P1 (16/16 task gắn mã `[UC-xxx]`)
- `p1_class_p1.drawio` — Class Diagram P1 (`createP1Router`, `P1DesignerService`, `file-validator.ts`, `catalog-scraper.ts`)
- `p1_seq_s1_upload_mockup_submit.drawio` — Sequence Diagram S1 (upload artwork, mockup 2D & gửi duyệt)
- `p1_sm_design.drawio` — State Machine `designs`
- `p1_erd_8_tables.drawio` — ERD chi tiết P1 (8 bảng + 1 bảng tham chiếu `users`)

### `04_P2/` (7 sơ đồ — Storefront, Giỏ hàng & Thanh toán)
- `p2_uc_diagram.drawio` — Use Case P2 (`UC-C01`–`UC-C05c`, `UC-C09 [PHASE 2]`, `UC-F07`)
- `p2_activity_checkout.drawio` — Activity Diagram P2 (3 lane dọc)
- `p2_bpmn_checkout.bpmn` — BPMN 2.0 P2 (14/14 task gắn mã `[UC-xxx]`)
- `p2_class_p2.drawio` — Class Diagram P2 (`createP2Router`, `P2StorefrontService`, `garment-pricing.ts`, `payment-gateways.ts`)
- `p2_seq_s2_checkout_payment.drawio` — Sequence Diagram S2 (đặt hàng & IPN thanh toán)
- `p2_sm_order.drawio` — State Machine `orders`
- `p2_erd_10_tables.drawio` — ERD chi tiết P2 (10 bảng + 2 bảng tham chiếu `users`, `designs`)

### `05_P4/` (10 sơ đồ — Hậu mãi, Tra cứu OTP, Đổi trả & Đối soát)
- `p4_uc_diagram.drawio` — Use Case P4 (`UC-C06`–`UC-C08a`, `UC-F04`–`UC-F09`)
- `p4_activity_aftersales.drawio` — Activity Diagram P4 (3 lane dọc)
- `p4_bpmn_aftersales.bpmn` — BPMN 2.0 P4 (31/31 task gắn mã `[UC-xxx]`)
- `p4_class_p4.drawio` — Class Diagram P4 (`createP4Router`, `P4AfterSalesService`, `ThreePlAdapterRegistry`)
- `p4_seq_s5_track_otp.drawio` — Sequence Diagram S5 (tra cứu đơn hàng qua OTP)
- `p4_seq_s6_return_refund.drawio` — Sequence Diagram S6 (đổi/trả, Fault Party & hoàn tiền)
- `p4_seq_s7_shipment_cancel.drawio` — Sequence Diagram S7 (vận đơn 3PL & hủy đơn trước in)
- `p4_sm_return_request.drawio` — State Machine `return_requests`
- `p4_sm_shipment_tracking.drawio` — State Machine `shipments`
- `p4_erd_10_tables.drawio` — ERD chi tiết P4 (10 bảng + 2 bảng tham chiếu `orders`, `users`)
