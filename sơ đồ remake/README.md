# Sơ đồ remake (chuẩn SmartGear — đồng bộ 39 bảng & code P3)

Thư mục này chứa bản vẽ lại các sơ đồ **Toàn hệ thống** và **Phân hệ P3 (trọng tâm bảo vệ)** theo phong cách đen trắng tối giản của báo cáo mẫu SmartGear. Không xóa hay chỉnh sửa bất kỳ file gốc nào có sẵn trên GitHub.

## Cách mở file
- File `.drawio`: mở bằng **draw.io Desktop** hoặc [app.diagrams.net](https://app.diagrams.net/)
- File `.bpmn`: mở bằng **Camunda Modeler** hoặc [demo.bpmn.io](https://demo.bpmn.io/)

## Danh sách file

### `01_SYSTEM_WIDE/` (Toàn hệ thống)
- `02_teecraft_master_uc.drawio` — Use Case tổng thể (đầy đủ mã UC, tách `UC-C02`/`UC-C03`, cập nhật 501 sản phẩm)
- `04_teecraft_erd_overview_clusters.drawio` — ERD tổng quan theo 6 cụm (39 bảng, 71 FK: 41 liên cụm + 30 nội cụm)
- `04_teecraft_erd_35_tables.drawio` — ERD chi tiết toàn hệ thống (đã đồng bộ 39 bảng)

### `02_P3/` (Phân hệ P3 — Kiểm duyệt SHTT, Điều phối xưởng in & Webhook)
- `p3_uc_diagram.drawio` — Use Case P3 (`UC-F01`–`UC-F08`, gồm `UC-F01c`)
- `p3_activity_fulfillment.drawio` — Activity Diagram P3 (3 lane dọc)
- `p3_bpmn_webhook.bpmn` — BPMN 2.0 Webhook P3 (20/20 task gắn mã `[UC-Fxx]`)
- `p3_class_p3.drawio` — Class Diagram P3 (khớp code thật: `createP3Router`, `P3FulfillmentService`, `PartnerAdapterRegistry`, `TeeCraftCustomAdapter`)
- `p3_seq_s3_approve_webhook.drawio` — Sequence Diagram S3 (duyệt mẫu & webhook)
- `p3_seq_s4_revoke_takedown.drawio` — Sequence Diagram S4 (takedown & thu hồi đơn)
- `p3_sm_production_order.drawio` — State Machine `production_orders`
- `p3_erd_7_tables.drawio` — ERD chi tiết P3 (8 bảng, gồm `factory_revoke_requests` + 4 bảng tham chiếu)
