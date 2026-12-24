# ĐẶC TẢ USE CASE PHÂN HỆ P4 (BƯỚC 2 — MỤC 3.2 & 3.3)
**Sinh viên phụ trách:** Nguyễn Đức Duy (MSSV: 24520385) | **Phân hệ:** P4 – Giao hàng, Tra cứu OTP, Đổi trả–Hoàn tiền & Dòng tiền 4 bên  
**Cập nhật mở rộng:** Phương án B (06/12/2026) — Nâng cấp P4 lên **10 bảng DB** (toàn hệ thống **35 bảng**), hỗ trợ `PARTIAL` refund, `refunds.return_request_id` nullable (`ORDER_CANCEL`), khai giá 3PL (`insured_value`) / `reship_fee`, Sổ cái 4 bên Escrow `T+7` (`financial_ledger_entries`), `designer_payouts` & `partner_settlements`.

## 1. Bảng tổng hợp 6 Use Case Phân hệ P4
| ID | Tên Use Case | Actor chính & phụ | Quan hệ UML | Tham chiếu Benchmark POD |
|---|---|---|---|---|
| UC-C06 | Tra cứu tiến độ đơn qua OTP (`/track`) | Customer, Email/ZNS, P3 (đọc) | «include» Sinh & xác thực OTP; «extend» Khóa 15p | Coolmate (`/order-tracking`), Redbubble, BurgerPrints |
| UC-C07 | Yêu cầu hủy đơn trước khi in (`/my-orders`) | Customer, P3 (`UC-F05`), P2, Email/ZNS | «include» Gọi API `REVOKE_ORDER` (P3) | Printway (`< In production`), BurgerPrints, Redbubble |
| UC-C08 | Yêu cầu đổi/trả hàng (`/returns`) | Customer, MinIO, Email/ZNS | «include» Đính kèm bằng chứng `ReturnEvidence` | CoolXPrint, Printway, Printful, Redbubble, Luật BVQLNTD Đ.37–38 |
| UC-F04 | Tạo Shipment & Theo dõi 3PL (`/admin/shipments`) | Ops, P3 (`Packed`), 3PL, P2, Email/ZNS | «extend» Giao thất bại tối đa 3 lần (G4) | GHN/GHTK (`3 lần`, `4×` cước), BurgerPrints, Printful (RTS 30 ngày) |
| UC-F06 | Xử lý đổi trả & Hoàn tiền (`/admin/returns`) | Ops/Reviewer, MinIO, P2 (`Payment`), Email | «include» Hoàn tiền qua `IPaymentRefundPort` + Ghi sổ cái | BurgerPrints (`fault_party`), Printful, Redbubble, VNPay Refund v2.1.0 |
| **UC-F09** | **Đối soát Công nợ Đối tác & Payout Designer (`/admin/finance`)** | **Ops / Kế toán, P1 (Designer), P3 (Partners)** | **«include» Giải ngân Escrow `T+7` & Cấn trừ Debit Note** | **Redbubble (Payout ngày 15 & threshold), Printful (Wallet), GHN Claim** |

## UC-C08 (Đặc tả chính theo Mục D3): Yêu cầu đổi/trả hàng (`Return Request`)
| Mục | Nội dung |
|---|---|
| **Use Case ID** | `UC-C08` (Đặc tả chính theo Mục D3) |
| **Use Case Name** | Yêu cầu đổi/trả hàng (`Return Request`) |
| **Actors** | Customer (Chính); Storage MinIO/S3, Email/ZNS Service (Phụ) |
| **Pre-conditions** | - Khách hàng đã đăng nhập hoặc xác thực OTP tại `/track`.<br>- `Order.status = Completed` và thời điểm gửi `<= 7 ngày` kể từ `delivered_at` (trừ hồ sơ `COPYRIGHT_TAKEDOWN` từ P3).<br>- Khách hàng đã xác nhận Chính sách đổi trả POD (Điều 37–38 Luật BVQLNTD 2023) ở bước Checkout (`FR-C-06`). |
| **Post-conditions** | - Bản ghi `ReturnRequest` tạo ở trạng thái `Submitted`; tối thiểu 1 `ReturnEvidence` lưu kho riêng MinIO.<br>- Nếu đơn đang trong kỳ Escrow `T+7`, hệ thống giữ nguyên trạng thái `ON_HOLD` cho `DESIGNER_ROYALTY` của đơn này để chờ Ops phân xử.<br>- Nếu quá hạn 7 ngày hoặc thiếu bằng chứng: hệ thống chặn submit. |
| **Main Flow** | 1. Khách hàng mở `/my-orders` hoặc `/track`, chọn đơn `Completed` và bấm *Yêu cầu đổi/trả*.<br>2. Hệ thống kiểm tra hạn `<= 7 ngày` từ `delivered_at`, hiển thị danh sách `order_items` kèm cảnh báo hàng POD không hỗ trợ đổi ý/nhầm size.<br>3. Khách hàng chọn `order_item_id` (đổi/trả toàn đơn hoặc 1 áo cụ thể), chọn `reason_code`, mô tả `reason_detail` và chọn `resolution_type` (`REFUND` hoặc `REPRINT`).<br>4. Khách hàng tải lên `>= 1` ảnh/video bằng chứng (toàn áo, tem size, vị trí lỗi; JPG/PNG/MP4 `<= 20MB`).<br>5. Hệ thống kiểm tra định dạng/dung lượng, lưu MinIO Private Bucket, tạo `ReturnRequest (Submitted)` và `ReturnEvidence`.<br>6. Ghi nhận `notifications` (Email/In-App) thông báo mã hồ sơ cho khách. |
| **Alternate Flow** | **AF1 – Đổi/trả một phần (`PARTIAL`):** Khách chọn riêng 1 item bị lỗi trong đơn nhiều áo; `return_requests.order_item_id` ghi nhận đúng item đó để tính số tiền hoàn `PARTIAL` ở `UC-F06`.<br>**AF2 – Yêu cầu in lại (`REPRINT`):** Khách chọn `resolution_type = REPRINT` thay vì nhận tiền. |
| **Exception Flow** | **EF1 – Quá hạn 7 ngày:** Khóa nút tạo yêu cầu, thông báo quá hạn bảo hành đổi trả.<br>**EF2 – Lý do `BUYER_REMORSE` / `WRONG_SIZE_BY_CUSTOMER`:** Cảnh báo không thuộc phạm vi hỗ trợ; nếu vẫn gửi, Ops từ chối tại `UC-F06`.<br>**EF3 – Thiếu hoặc lỗi file bằng chứng:** Trả `HTTP 400`, giữ nguyên form để tải lại. |

## UC-C06: Tra cứu tiến độ đơn hàng qua OTP (`/track`)
- **Tóm tắt chuẩn:** Nhập `order_code` + Email -> kiểm tra `locked_until` -> sinh OTP 6 số CSPRNG lưu `otp_hash` (`tracking_requests.status = OTPSent`, hạn 5 phút) -> xác thực thành công (`Verified`) -> hợp nhất `production_status_history` (P3) + `shipments`/`tracking_history` (P4) hiển thị Timeline `<= 2 giây`. Sai `>= 5` lần -> `Locked` **15 phút**; resend cooldown 60s (tối đa 3 lần/15p).

## UC-C07: Yêu cầu hủy đơn trước khi in (`Customer Cancel UI → P3 Revoke`)
- **Tóm tắt chuẩn:** Khách bấm Hủy khi `Order = Approved` và `ProductionOrder < InProduction` -> P4 gọi P3 `IOrderRevokePort.revokeOrder()`.
  - Nếu P3 hủy thành công (`200 OK {revoked: true}` -> `ProductionOrder.Revoked`): P2 chuyển `Order.Canceled`, gọi P4/P2 tạo giao dịch hoàn tiền với `refunds.refund_source = 'ORDER_CANCEL'` và **`return_request_id = NULL`**, đồng thời ghi bút toán `REFUND_CUSTOMER` & `ORDER_CANCEL_REVERSAL` vào `financial_ledger_entries`.
  - Nếu xưởng trả `409 ALREADY_PRINTING`: P3 giữ nguyên tiến độ, không retry hủy; P4 báo khách đơn đã vào in không thể hủy.

## UC-F04: Tạo Shipment qua 3PL, Theo dõi & Xử lý Giao thất bại 3 lần
- **Tóm tắt chuẩn:** Nhận `production.order.packed` từ P3 -> tạo `shipments`:
  - **Quy tắc khai giá 3PL (chống lỗ GHN `4×` cước):** Nếu giá trị đơn `orders.total_amount > 4 * shipping_fee`, tự động gán `shipments.insured_value = orders.total_amount` khi gọi `I3PLAdapter`.
  - Đồng bộ callback `PickedUp -> InTransit -> Delivered` -> P2 `Order.Completed`, đồng thời ghi **bộ bút toán tách dòng tiền ban đầu** vào `financial_ledger_entries` (`ORDER_REVENUE`, `FACTORY_COST`, `CARRIER_FEE`, `GATEWAY_FEE`, `DESIGNER_ROYALTY` với `hold_until = delivered_at + 7 ngày`, `PLATFORM_MARGIN`).
  - **Chốt G4 (`failed_attempts = 3`, `DeliveryFailed`):** Dừng giao tự động, bật cảnh báo đỏ 48h: nếu `CUSTOMER` (sai địa chỉ/bom hàng) -> lưu kho **30 ngày** (chuẩn Printful); khách muốn gửi lại phải đóng **`shipments.reship_fee`**, quá 30 ngày đóng đơn & thanh lý (không hoàn tiền áo); nếu `CARRIER` -> giao lại/hoàn tiền + lập Claim đòi bồi thường 3PL.

## UC-F06: Kiểm duyệt Đổi/Trả, Phân định `fault_party` & Hoàn tiền
- **Main Flow:** Ops mở `/admin/returns` -> xem ảnh Signed URL 15p -> gán `fault_party` (`FACTORY`, `CARRIER`, `DESIGNER_TEECRAFT`, `CUSTOMER`) -> duyệt `REFUND` -> tạo `refunds (Processing, refund_source='RETURN_REQUEST'|'COPYRIGHT_TAKEDOWN', idempotency_key UQ)` -> gọi P2 `IPaymentRefundPort` (VNPay Refund API v2.1.0: `vnp_Command='refund'`, `vnp_Amount = amount * 100`, `vnp_TransactionType='02'|'03'`, `vnp_RequestId=idempotency_key`, `HMAC-SHA512`).
- **Xử lý sau khi `Payment` xác nhận thành công:**
  1. Cập nhật `Refund.Succeeded`, `ReturnRequest.Refunded -> Closed`.
  2. **Kiểm tra tổng tiền hoàn (`PARTIAL` vs `FULL`):** Chỉ chuyển `Order.Refunded` và `Payment.Refunded` khi `SUM(refunds.amount WHERE status = 'Succeeded') >= payments.amount` (tránh ép toàn bộ đơn sang `Refunded` khi khách chỉ hoàn 1 áo trong đơn nhiều áo).
  3. **Tự động ghi bút toán đối ứng vào `financial_ledger_entries`:**
     - `REFUND_CUSTOMER` (`DEBIT` quỹ sàn).
     - Tùy `fault_party`: nếu `FACTORY` -> ghi `FACTORY_CLAWBACK` (Debit Note trừ `100%` giá in của Xưởng) + hủy `DESIGNER_ROYALTY` đang `ON_HOLD`; nếu `CARRIER` -> ghi `CARRIER_CLAIM` (công nợ đòi 3PL, tối đa `4×` cước hoặc `insured_value`); nếu `DESIGNER_TEECRAFT` (`DL-07`) -> **giữ nguyên `FACTORY_COST` trả xưởng** và ghi `DESIGNER_CLAWBACK` thu hồi vào ví Designer.

## UC-F09: Đối soát Công nợ Đối tác & Chi trả Hoa hồng Designer (`/admin/finance`)
| Mục | Nội dung |
|---|---|
| **Use Case ID** | `UC-F09` |
| **Use Case Name** | Đối soát Công nợ Xưởng/3PL & Chi trả Hoa hồng Designer (`Escrow T+7` & Payout) |
| **Actors** | Ops / Kế toán (Chính); P1 (`designer_profiles`), P3 (`partners`) (Phụ) |
| **Pre-conditions** | - Đã có dữ liệu bút toán trên bảng `financial_ledger_entries`.<br>- Người thực hiện có vai trò `OPS` hoặc `ADMIN`. |
| **Post-conditions** | - Các bút toán `DESIGNER_ROYALTY` quá hạn `hold_until (T+7 ngày)` và không có `ReturnRequest` mở được chuyển sang `RELEASED`, tổng hợp vào `designer_payouts`.<br>- Bảng `partner_settlements` chốt `net_payable = gross_payable - debit_note_clawback - carrier_claim_recovered` cho từng kỳ đối soát Xưởng/3PL. |
| **Main Flow** | 1. **Job tự động giải ngân Escrow hàng ngày:** Quét `financial_ledger_entries` có `entry_type = 'DESIGNER_ROYALTY'`, `settlement_status = 'ON_HOLD'`, `hold_until <= NOW()` và đơn hàng **không** có `ReturnRequest` đang ở trạng thái `Submitted`/`UnderReview`/`Approved`/`RefundPending` -> ghi nhận đủ điều kiện chi trả (`AVAILABLE`).<br>2. **Tổng hợp kỳ Payout Designer (ngày 15 hàng tháng, chuẩn Redbubble):** Tính `gross_royalty` (tổng royalty đã qua Escrow), trừ `clawback_amount` (tổng `DESIGNER_CLAWBACK` từ các sự cố `DL-07`), ra `net_amount`. Nếu `net_amount >= min_threshold (200.000đ)` -> tạo `designer_payouts (Pending -> Processing -> Paid)` kèm `bank_ref`; nếu `< 200.000đ` -> đặt `status = 'RolledOver'` cộng dồn sang tháng sau.<br>3. **Đối soát công nợ Xưởng in & 3PL (`/admin/finance`):** Chọn kỳ đối soát (`period_start .. period_end`) và đối tác (`FACTORY` hoặc `CARRIER`), hệ thống tổng hợp tự động `gross_payable` (tổng tiền in / cước giao) trừ `debit_note_clawback` (`FACTORY_CLAWBACK`) hoặc `carrier_claim_recovered` (`CARRIER_CLAIM`) -> tạo `partner_settlements (Draft -> Reconciling -> Approved -> Settled)`.<br>4. Ops xuất bảng kê đối soát, xác nhận thanh toán thực tế (`settled_at`) và lưu vết `approved_by`. |
| **Exception Flow** | **EF1 – Số dư ví Designer bị âm do `DESIGNER_CLAWBACK` (`DL-07`):** `net_amount <= 0` -> giữ ở trạng thái `RolledOver` (âm lũy kế) cho đến khi các đơn hợp lệ sau bù đắp đủ, hoặc Admin khóa rút tiền nếu vi phạm bản quyền cố ý. |
