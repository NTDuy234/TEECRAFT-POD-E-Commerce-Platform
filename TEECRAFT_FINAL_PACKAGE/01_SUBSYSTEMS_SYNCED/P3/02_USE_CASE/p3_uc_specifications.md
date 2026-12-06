# ĐẶC TẢ USE CASE — PHÂN HỆ P3 (IP MODERATION & FULFILLMENT OPERATIONS)

**Dự án:** TeeCraft – Nền tảng TMĐT B2C Print-on-Demand (Build từ đầu, Layered Architecture + Modular Monolith)  
**Phân hệ:** P3 – Kiểm duyệt bản quyền & Đồng bộ xưởng (`F – Fulfillment & Admin`)  
**Ranh giới:** Không gồm `UC-F04`, `UC-F06` (thuộc P4) và `UC-F07` (thuộc P2).

---

## 1. Bảng danh sách Use Case Phân hệ P3

| Mã UC | Tên Use Case | Tác nhân chính | Quan hệ (`<<include>>` / `<<extend>>`) | Phạm vi | FR / NFR liên quan |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UC-F01** | Kiểm duyệt thiết kế (Approve / Reject & Takedown) | Reviewer, Admin, Phân hệ P1, Storage Service, Notification Service | `<<include>>` Xem file gốc Signed URL 15p, Checklist SHTT 5 tiêu chí; `<<extend>>` Reject kèm lý do, Hậu kiểm Notice & Takedown | MVP Core | `FR-F-01`, `FR-F-02`, `FR-F-03`, `NFR-02`, `NFR-07` |
| **UC-F02** | Đồng bộ đơn sang xưởng (Pre-flight & Webhook) | System (P3 Worker), Phân hệ P2, Print Factory | `<<include>>` Pre-flight Check & Tạo `ProductionOrder`, Auto-retry 3×5 phút & Idempotency; `<<extend>>` Cảnh báo đỏ `FailedFinal` | MVP Core | `FR-F-04`, `FR-F-05`, `FR-F-06`, `NFR-02`, `NFR-03`, `NFR-10` |
| **UC-F03** | Theo dõi & Tiếp nhận Callback tiến độ xưởng | Print Factory, Ops, Phân hệ P2, Phân hệ P4 | `<<include>>` Xác thực HMAC/Timestamp/`X-Event-Id`/State Guard, Bàn giao `production.order.packed` sang P4 | MVP Core | `FR-F-07`, `NFR-P3-01`, `NFR-P3-02` |
| **UC-F05** | Xử lý hủy đơn 2 pha (`REVOKE_ORDER`) | Ops, Phân hệ P2/P4 (`UC-C07`), Print Factory | `<<extend>>` Từ chối hủy (`HTTP 409 ALREADY_PRINTING`) | MVP Core | `FR-F-09`, `NFR-07`, `NFR-P3-02` |
| **UC-F08** | Giám sát Webhook & Xử lý thủ công (Manual Retry / Failover) | Ops, Admin, Print Factory | `<<extend>>` Cấu hình xưởng đối tác (`partners`) | MVP Core | `FR-F-11`, `NFR-03`, `NFR-07` |
| **UC-C09** | *(Liên kết mở rộng)* Kiểm duyệt artwork khách tự upload cấp đơn hàng | Customer (P2), Reviewer | `<<include>>` `UC-F01` (sử dụng chung quy trình Checklist & Signed URL 15p) | `[PHASE 2]` | `FR-F-02`, `FR-F-03` |

---

## 2. Phân biệt hai tình huống kiểm duyệt (MVP Core vs `[PHASE 2]`)

1. **Tình huống 1 – Tiền kiểm duyệt mẫu thiết kế của Designer (`DesignVersion` từ P1) — MVP Core:**
   * Diễn ra **trước khi xuất bản** (`Design.status = Submitted` → `Approval.target_type = 'DESIGN_VERSION'`).
   * Reviewer duyệt 1 lần; khi `Approved`, P1 chuyển `Design.status = Published` lên Storefront P2. Khi khách mua mẫu này và thanh toán thành công (`Payment.Success`), hệ thống tự động duyệt đơn (`Order.Approved`, `actor = SYSTEM`, theo `FR-F-04`) và đi thẳng vào `UC-F02` mà không đưa qua hàng đợi Reviewer nữa.
2. **Tình huống 2 – Kiểm duyệt cấp đơn hàng (`Order.PendingApproval` từ `UC-C09`) — `[PHASE 2]`:**
   * Chỉ phát sinh ở giai đoạn mở rộng khi khách hàng tự tải ảnh cá nhân lên áo lúc đặt hàng (`Approval.target_type = 'ORDER'`).
   * Nếu `Approved`, P2 chuyển `Order.Approved` để vào `UC-F02`; nếu `Rejected`, P3 ghi `Approval.Rejected` và phát kết quả để P2 ghi `Order.Rejected` và phối hợp hoàn tiền.

---

## 3. Đặc tả chi tiết 5 Use Case Phân hệ P3

### 3.1. UC-F01: Kiểm duyệt thiết kế (Approve / Reject & Takedown)
| Mục | Nội dung đặc tả |
| :--- | :--- |
| **Use Case ID** | `UC-F01` |
| **Use Case Name** | Kiểm duyệt thiết kế (Approve / Reject & Hậu kiểm Takedown) |
| **Actors** | Reviewer (chính), Admin, Phân hệ P1, Storage Service (MinIO/S3), Notification Service, Phân hệ P2/P4 (khi Takedown) |
| **Pre-conditions** | 1. Reviewer/Admin đã đăng nhập hợp lệ với quyền `REVIEWER` hoặc `ADMIN` (`FR-F-01`).<br>2. Tồn tại hồ sơ `approvals` ở trạng thái `Pending` do P1 gửi sang (`Design.status = Submitted`), hoặc tồn tại mẫu đang `Published` có khiếu nại bản quyền hợp lệ (nhánh Takedown). |
| **Post-conditions** | 1. `approvals.status` cập nhật thành `Approved` hoặc `Rejected`; `approval_logs` ghi thêm 1 dòng bất biến (`APPROVED`, `REJECTED` hoặc `TAKEDOWN`).<br>2. P1 nhận sự kiện để cập nhật `Design.status` (`Published`, `Rejected`, hoặc `TakenDown`).<br>3. Nếu `TAKEDOWN`, các `ProductionOrder` liên quan được rà soát và xử lý theo trạng thái thực tế. |
| **Main Flow** | 1. Reviewer truy cập `/admin/review` và chọn một hồ sơ `Pending` trong hàng đợi.<br>2. Hệ thống P3 gọi Storage Service cấp **Signed URL thời hạn 15 phút** (`NFR-02`) trỏ tới `file_key` trong private bucket và hiển thị cùng metadata (tiêu đề, tags, DPI, `file_hash`).<br>3. Reviewer kiểm tra hình ảnh gốc và đối chiếu **Checklist SHTT 5 tiêu chí**: (1) Bản quyền nhân vật/tác phẩm; (2) Nhãn hiệu/Logo bảo hộ; (3) Quyền hình ảnh người nổi tiếng; (4) Chống sao chép biến thể (Copycat); (5) Thuần phong mỹ tục & Pháp luật VN.<br>4. Reviewer tích đủ 5 tiêu chí đạt và nhấn **Approve**.<br>5. Hệ thống kiểm tra Optimistic Locking (`WHERE status = 'Pending'`), cập nhật `approvals.status = 'Approved'`, lưu `checklist_json`, `reviewer_id`, `reviewed_at`.<br>6. Hệ thống ghi 1 dòng mới vào `approval_logs` (`action = 'APPROVED'`, `from_status = 'Pending'`, `to_status = 'Approved'`).<br>7. Hệ thống phát sự kiện `approval.approved` sang P1 (P1 chuyển `Design.Published`) và gửi thông báo tới Designer. |
| **Alternate Flow** | • **AF1 – Từ chối mẫu (`Reject`):** Tại bước 4, nếu vi phạm bất kỳ tiêu chí nào, Reviewer chọn **Reject**, bắt buộc chọn `reason_code` (`COPYRIGHT_INFRINGEMENT`, `TRADEMARK_VIOLATION`, `PUBLICITY_RIGHTS`, `LOW_PRINT_QUALITY`, `PROHIBITED_CONTENT`) và nhập `reason_detail`. P3 cập nhật `approvals.status = 'Rejected'`, ghi `approval_logs` (`REJECTED`), phát `approval.rejected` để P1 chuyển `Design.Rejected` và gửi email lý do cho Designer.<br>• **AF2 – Hậu kiểm `Notice & Takedown`:** Với mẫu đang `Published`, Reviewer/Admin chọn **Takedown**, nhập lý do + `evidence_url`. P3 ghi `approval_logs` (`TAKEDOWN`), phát `design.takedown` để P1 chuyển `Design.TakenDown` (ẩn khỏi P2) và rà soát toàn bộ `ProductionOrder` chưa hoàn tất chứa `design_version_id` vi phạm (`Pending` → chặn dispatch & `Revoked`; `Sending`/`Retrying` → đối soát; `Acknowledged` → gọi `REVOKE_ORDER`; `InProduction`/`Packed` → không tự động hủy/hoàn tiền, lập hồ sơ sự cố chuyển P2/P4).<br>• **AF3 – `[PHASE 2]` Duyệt cấp đơn (`UC-C09`):** Khi `target_type = 'ORDER'`, P3 phát kết quả về P2 để cập nhật `Order.Approved` hoặc `Order.Rejected`. |
| **Exception Flow** | • **EF1 – Signed URL hết hạn (>15 phút):** Storage Service trả `HTTP 403 Forbidden`; UI hiển thị nút *Làm mới liên kết* để P3 cấp lại Signed URL 15 phút mới.<br>• **EF2 – Xung đột duyệt đồng thời:** Nếu 2 Reviewer cùng bấm duyệt, người thứ hai nhận `HTTP 409 Conflict` do điều kiện `status = 'Pending'` không còn thỏa mãn. |
| **FR/NFR liên quan** | `FR-F-01`, `FR-F-02`, `FR-F-03`; `NFR-02`, `NFR-07` |

---

### 3.2. UC-F02: Đồng bộ đơn sang xưởng (Pre-flight & Webhook)
| Mục | Nội dung đặc tả |
| :--- | :--- |
| **Use Case ID** | `UC-F02` |
| **Use Case Name** | Đồng bộ đơn sang xưởng in qua API/Webhook |
| **Actors** | System (P3 Production Service & BullMQ Worker), Phân hệ P2, Storage Service, Print Factory (Mock Print Factory), Ops (khi cảnh báo đỏ) |
| **Pre-conditions** | 1. Đơn hàng từ P2 đã thanh toán thành công (`Payment.Success`) và ở trạng thái `Order.Approved` (`actor = SYSTEM` cho mẫu `Published`, hoặc đã qua duyệt `UC-C09 [PHASE 2]`).<br>2. Có ít nhất 1 xưởng in đối tác ở trạng thái `ACTIVE` trong bảng `partners`. |
| **Post-conditions** | 1. Khởi tạo `production_orders` (`UNIQUE(order_id)`), `production_items`, `production_status_history` và `webhook_logs` (1 dòng cho mỗi attempt).<br>2. Thành công: `ProductionOrder.status = Acknowledged`, lưu `partner_order_id`.<br>3. Thất bại sau 4 lần thử (1 lần đầu + 3 retry) hoặc lỗi 4xx: `ProductionOrder.status = FailedFinal` + Cảnh báo đỏ Dashboard. |
| **Main Flow** | 1. P3 tiếp nhận sự kiện đơn `Order.Approved` từ P2.<br>2. Hệ thống thực hiện **Pre-flight Check**: xác minh mọi `DesignVersion` vẫn `Published` (không bị `TakenDown`), mã `partner_sku`/`print_area` hợp lệ, tồn tại `file_key` và địa chỉ nhận hàng đầy đủ; chọn 1 xưởng `ACTIVE` có `priority` nhỏ nhất.<br>3. Trong 1 giao dịch ACID, P3 tạo `production_orders` (`Pending`, `retry_count = 0`), snapshot `production_items` kèm Signed URL 24 giờ (`NFR-02`), ghi `production_status_history` (`NULL -> Pending`, `source = SYSTEM`) và đẩy job vào Redis/BullMQ.<br>4. Worker lấy job, kiểm tra đơn chưa bị hủy/`TakenDown` và gia hạn Signed URL 24h nếu hết hạn; cập nhật `ProductionOrder.status = Sending`.<br>5. `PartnerIntegrationService` gọi `IPartnerAdapter` đóng gói JSON chuẩn (`TeeCraft Custom Protocol`) kèm `Idempotency-Key: idem_po_<production_order_id>`, ghi dòng `webhook_logs` (`OUTBOUND`, `attempt_no = retry_count + 1`, `partner_id`, `Pending`), gửi HTTPS POST tới `{partner.api_base_url}{partner.create_order_path}` với **timeout 15 giây** (`NFR-03`).<br>6. Xưởng in trả `HTTP 200/202` kèm `partner_order_id`. P3 ghi `webhook_logs` (`Success`), lưu `partner_order_id`, chuyển `ProductionOrder.status = Acknowledged` và ghi `production_status_history`. |
| **Alternate Flow** | • **AF1 – Gặp lỗi tạm thời / Timeout 15s (`retry_count < 3`):** Khi gặp lỗi mạng, timeout 15s, `HTTP 408`, `429` hoặc `5xx`, P3 ghi `webhook_logs` (`PendingRetry`), tăng `retry_count` (`1..3`), chuyển `ProductionOrder.status = Retrying` và đặt `next_retry_at = now() + 5 phút`. Khi đến hạn, nếu lần trước bị timeout, Worker gọi `GET {partner.status_lookup_path}` để đối soát trước; nếu xưởng chưa tạo đơn thì gửi lại với cùng `partner_id` và `Idempotency-Key` (tối đa 3 lần retry bổ sung = tổng 4 lần thử).<br>• **AF2 – Đơn gửi trùng từ P2:** Nếu `order_id` đã tồn tại trong `production_orders`, hệ thống trả về bản ghi hiện có (Idempotency). |
| **Exception Flow** | • **EF1 – Vượt quá 3 lần retry (lần thử 4 thất bại) hoặc lỗi 4xx (`400/401/403/422`):** Dừng retry ngay, chuyển `ProductionOrder.status = FailedFinal`, ghi `webhook_logs` (`Failed`) và bật **Cảnh báo đỏ** trên `/admin/production`.<br>• **EF2 – Mẫu bị `TakenDown` lúc Pre-flight hoặc trước khi dispatch:** Dừng tạo/gửi đơn, chuyển `Pending -> Revoked` (nếu chưa từng dispatch) và chuyển hồ sơ cho P2/P4.<br>• **EF3 – Không có xưởng `ACTIVE` hoặc thiếu SKU/địa chỉ:** Dừng tạo lệnh và bật cảnh báo cấu hình cho Ops. |
| **FR/NFR liên quan** | `FR-F-04`, `FR-F-05`, `FR-F-06`; `NFR-02`, `NFR-03`, `NFR-10`, `NFR-P3-02` |

---

### 3.3. UC-F03: Theo dõi & Tiếp nhận Callback tiến độ xưởng
| Mục | Nội dung đặc tả |
| :--- | :--- |
| **Use Case ID** | `UC-F03` |
| **Use Case Name** | Theo dõi & Tiếp nhận Callback tiến độ xưởng và Bàn giao P4 |
| **Actors** | Print Factory (chính), Ops, Phân hệ P2 (`OrderProductionStatusPort`), Phân hệ P4 |
| **Pre-conditions** | `ProductionOrder` đã ở trạng thái `Acknowledged` hoặc `InProduction` và có `partner_order_id`. |
| **Post-conditions** | 1. `ProductionOrder` chuyển tuyến tính `Acknowledged -> InProduction -> Packed`; ghi `production_status_history` (`source = CALLBACK`) và `webhook_logs` (`INBOUND`).<br>2. P2 đồng bộ `Order.status` (`InProduction` / `Packed`) qua `OrderProductionStatusPort`.<br>3. Khi đạt `Packed`, phát sự kiện `production.order.packed` sang P4. |
| **Main Flow** | 1. Xưởng in gửi yêu cầu `POST /api/partner/callback` kèm headers `X-Event-Id`, `X-Timestamp`, `X-Signature` (TeeCraft Custom Protocol) và payload `{partner_order_id, production_order_id, status}`. <br>2. `PartnerCallbackController` đọc `rawBody` bytes; `WebhookHandler` kiểm tra `|now - X-Timestamp| <= 300s` và xác thực `HMAC-SHA256(secret, X-Timestamp + "." + rawBody)` bằng `timingSafeEqual` (`NFR-P3-01`).<br>3. Hệ thống kiểm tra `X-Event-Id` trong `webhook_logs` (`direction = 'INBOUND'`).<br>4. `ProductionStateMachine` kiểm tra chuyển trạng thái tuyến tính hợp lệ: `Acknowledged -> InProduction` hoặc `InProduction -> Packed`.<br>5. P3 cập nhật `ProductionOrder.status` (lưu `packed_at` nếu `Packed`), ghi `production_status_history`, ghi `webhook_logs` (`INBOUND`, `Success`), gọi `OrderProductionStatusPort` để P2 cập nhật `Order`.<br>6. Nếu trạng thái mới là `Packed`, `EventPublisher` phát sự kiện `production.order.packed` sang P4 (chứa `production_order_id`, `partner_order_id`, `order_id`, `packed_at`, `items`, `shipping_address_ref`) và trả `HTTP 200 OK` cho xưởng. |
| **Alternate Flow** | • **AF1 – Callback trùng `X-Event-Id`:** Nếu `X-Event-Id` đã tồn tại trong `webhook_logs`, trả `HTTP 200 OK` no-op ngay lập tức mà không cập nhật lại trạng thái hay ghi trùng lịch sử (`NFR-P3-02`).<br>• **AF2 – Ops tra cứu tiến độ:** Ops xem danh sách đơn và lịch sử chuyển trạng thái trên `/admin/production`. |
| **Exception Flow** | • **EF1 – Sai chữ ký HMAC hoặc `X-Timestamp` > 5 phút:** Trả `HTTP 401 Unauthorized` và ghi log cảnh báo.<br>• **EF2 – Callback nhảy bước (`Packed` khi đang `Acknowledged`):** State Guard chặn cập nhật ngay; lưu raw payload vào `webhook_logs` với cờ đối soát, gọi `status_lookup` hoặc đưa vào hàng chờ đối soát Ops.<br>• **EF3 – Callback cũ (`InProduction` khi đã `Packed`):** Không lùi trạng thái, ghi log `STALE_EVENT`, trả `HTTP 200 OK`.<br>• **EF4 – Callback muộn sau `Revoked`:** Tuyệt đối không ghi đè `Revoked`; lưu `webhook_logs` và bật cảnh báo đỏ đối soát cho Ops. |
| **FR/NFR liên quan** | `FR-F-07`; `NFR-07`, `NFR-P3-01`, `NFR-P3-02` |

---

### 3.4. UC-F05: Xử lý hủy đơn 2 pha (`REVOKE_ORDER`)
| Mục | Nội dung đặc tả |
| :--- | :--- |
| **Use Case ID** | `UC-F05` |
| **Use Case Name** | Xử lý hủy đơn sản xuất 2 pha (`REVOKE_ORDER`) |
| **Actors** | Ops (chính), Phân hệ P2/P4 (từ `UC-C07`), Print Factory |
| **Pre-conditions** | Nhận yêu cầu hủy đơn (`order_id`) từ P2/P4 (`UC-C07`) hoặc từ quy trình `TAKEDOWN` (`UC-F01`), kèm `ProductionOrder` tương ứng. |
| **Post-conditions** | 1. Nếu hủy thành công: `ProductionOrder.status = Revoked`, phát sự kiện `production.order.revoked` để P2 cập nhật `Order.Canceled`.<br>2. Nếu bị từ chối do đã in: Giữ nguyên trạng thái sản xuất hiện tại, không retry lệnh hủy, thông báo cho P2/P4. |
| **Main Flow** | 1. P3 tiếp nhận yêu cầu hủy đơn và khóa bản ghi `production_orders` để kiểm tra trạng thái hiện tại.<br>2. Xác định đơn đang ở trạng thái `Acknowledged` (đã có `partner_order_id`, chưa vào `InProduction`).<br>3. P3 gọi `POST {partner.api_base_url}{partner.revoke_path}` gửi `{event_type: "production.order.revoke", production_order_id, partner_order_id, reason}`.<br>4. Xưởng in xác nhận chưa đưa lên chuyền in và trả `HTTP 200 OK {"revoked": true}`.<br>5. P3 ghi `webhook_logs` (`Success`), cập nhật `ProductionOrder.status = Revoked`, ghi `production_status_history` và phát sự kiện `production.order.revoked` sang P2 để P2 ghi `Order.Canceled` (và P4 xử lý hoàn tiền nếu có). |
| **Alternate Flow** | • **AF1 – Hủy nội bộ khi ở `Pending`:** Nếu chứng minh job chưa từng dispatch ra ngoài, P3 chuyển thẳng `Pending -> Revoked` nội bộ không cần gọi xưởng.<br>• **AF2 – Đơn ở `Sending`, `Retrying` hoặc `FailedFinal`:** Bắt buộc gọi `status_lookup_path` hoặc chuyển Ops đối soát trực tiếp với xưởng trước khi kết luận; chỉ chuyển `Revoked` khi có xác nhận đơn không tồn tại hoặc đã được xưởng thu hồi an toàn. |
| **Exception Flow** | • **EF1 – Đơn đã ở `InProduction` hoặc `Packed`:** Từ chối hủy ngay (`HTTP 409 Conflict`), không gọi API xưởng.<br>• **EF2 – Xưởng trả `HTTP 409 Conflict (ALREADY_PRINTING)`:** Tuyệt đối **KHÔNG retry** lệnh hủy; giữ nguyên trạng thái sản xuất và trả lý do từ chối về P2/P4.<br>• **EF3 – Timeout/5xx khi gọi `revoke_path`:** Ghi `webhook_logs` (`Failed`) và bật cảnh báo khẩn cho Ops đối soát trực tiếp với xưởng. |
| **FR/NFR liên quan** | `FR-F-09`; `NFR-07`, `NFR-P3-02` |

---

### 3.5. UC-F08: Giám sát Webhook & Xử lý thủ công (Manual Retry / Failover)
| Mục | Nội dung đặc tả |
| :--- | :--- |
| **Use Case ID** | `UC-F08` |
| **Use Case Name** | Giám sát Webhook Monitor & Xử lý sự cố thủ công (Manual Retry / Failover) |
| **Actors** | Ops (chính), Admin, Print Factory |
| **Pre-conditions** | Ops/Admin đăng nhập với quyền `OPS` hoặc `ADMIN`; tồn tại bản ghi `ProductionOrder` ở trạng thái `FailedFinal` (hoặc cảnh báo callback bất thường) hoặc cần quản trị cấu hình `partners`. |
| **Post-conditions** | 1. Đơn `FailedFinal` được đẩy lại (`Sending`) qua cùng xưởng hoặc xưởng `ACTIVE` mới sau đối soát.<br>2. Mọi thao tác được ghi vào `production_status_history` (`source = OPS`, kèm audit note/bằng chứng đối soát) và `webhook_logs` (lưu `partner_id` theo từng attempt). |
| **Main Flow** | 1. Ops mở `/admin/production` / Webhook Monitor, lọc các đơn đang có cảnh báo đỏ (`FailedFinal`, callback nhảy bước, callback muộn sau `Revoked`).<br>2. Ops kiểm tra chi tiết chuỗi `webhook_logs` (attempt 1..4, `http_status`, `request_payload`, `last_error`, `partner_id`).<br>3. Ops thực hiện đối soát với xưởng hiện tại (gọi `status_lookup` hoặc liên hệ trực tiếp) để xác nhận nguyên nhân lỗi và chắc chắn đơn chưa được tạo trùng.<br>4. Ops chọn **Manual Retry** (nếu xưởng cũ đã khôi phục), nhập `note` đối soát và kích hoạt `POST /api/admin/production/{id}/retry`.<br>5. Hệ thống kiểm tra `Design != TakenDown`, chuyển `ProductionOrder.status = Sending`, ghi `production_status_history` (`source = OPS`, kèm `note`) và đẩy job gửi lại với cùng `Idempotency-Key`. |
| **Alternate Flow** | • **AF1 – Manual Partner Failover (Chuyển xưởng dự phòng):** Nếu xưởng cũ ngừng hoạt động hoặc từ chối xử lý, sau khi có bằng chứng đối soát xác nhận xưởng cũ chưa tạo đơn hoặc đã đóng/thu hồi an toàn (`reconciliation_evidence`), Ops chọn `target_partner_id` (trạng thái `ACTIVE`), nhập `note` + `reconciliation_evidence`. P3 cập nhật `production_orders.partner_id`, tạo `Idempotency-Key` mới cho xưởng mới, đẩy `Sending` và lưu `partner_id` mới vào `webhook_logs` cho attempt mới.<br>• **AF2 – Quản trị cấu hình xưởng (`Admin`):** Admin thêm/cập nhật thông tin `partners` (`api_base_url`, `create_order_path`, `revoke_path`, `status_lookup_path`, `priority`, `status`, khóa mã hóa). |
| **Exception Flow** | • **EF1 – Thiếu bằng chứng đối soát khi Failover hoặc xưởng đích không `ACTIVE`:** API trả `HTTP 400 / 409`, chặn chuyển xưởng để chống sản xuất trùng ở 2 xưởng.<br>• **EF2 – Thiết kế vừa bị `TakenDown`:** Chặn Manual Retry/Failover và chuyển sang quy trình xử lý `TakenDown`. |
| **FR/NFR liên quan** | `FR-F-11`; `NFR-03`, `NFR-07`, `NFR-10` |
