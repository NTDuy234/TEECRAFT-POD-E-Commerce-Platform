# HỒ SƠ ĐẶC TẢ ĐẦU VÀO FIGMA THỐNG NHẤT TOÀN HỆ THỐNG TEECRAFT (P1 – P2 – P3 – P4)

- **Dự án:** Hệ thống Thương mại điện tử B2C Print-on-Demand **TeeCraft** (EC312 – Nhóm 3)
- **Kiến trúc mục tiêu:** Layered Architecture + Modular Monolith (Build từ đầu)
- **Chuẩn UI tham chiếu duy nhất:** **TeeFury Light-Modern** (`UI_BENCHMARK_DECISION.md`, kiểm chứng DOM/CSS ngày `02/12/2026` tại `https://teefury.com/`) kết hợp đối chiếu xuyên suốt 3 nguồn chuẩn ngành (**TeeFury, Printify & Shopee**) tại `TEECRAFT_UI_UX_BENCHMARK_MATRIX.md`.
- **Mục tiêu tệp:** Khóa cứng Design System, Sitemap 25 màn hình, Phân quyền 6 vai trò, 5 Luồng bấm Prototype khép kín, Nhãn trạng thái 14 đối tượng, Thông báo lỗi chuẩn và Ranh giới `[PHASE 2]` để khi chuyển sang thiết kế Figma cả 4 phân hệ đồng bộ **100%** với Báo cáo đồ án & CSDL 38 bảng.

---

## 1. Design System Tokens & Quy chuẩn Giao diện Sạch (Clean UI Rules)

### 1.1. Bảng Token Màu sắc, Kiểu chữ & Bo góc (Trích xuất từ TeeFury `1440×900`)
| Nhóm Token | Tên Token | Giá trị HEX / Spec | Vai trò áp dụng trên TeeCraft (Storefront + Portals) |
|:---|:---|:---|:---|
| **Background** | `bg/canvas` | `#FFFFFF` | Nền trang chính, Header, Product Card, nền bảng & Sidebar sáng |
| **Background** | `bg/surface-subtle` | `#F7F9FA` | Nền khu vực Admin Canvas, Footer sáng, thanh bộ lọc |
| **Background** | `bg/mockup-neutral` | `#F1F1F1` | Nền khung ảnh mockup áo thun (PDP/Catalog) & khung xem file duyệt |
| **Brand** | `brand/primary` | `#00B9BD` | Thanh điều hướng active, pill chọn kiểu áo, tab đang chọn |
| **Brand** | `brand/primary-hover` | `#00999D` | Top Announcement Bar, hover liên kết/pill Teal |
| **Brand** | `brand/primary-text` | `#007A7E` | Chữ tên tác giả (`bởi <Designer>`), link nhấn đạt tương phản WCAG AA |
| **Brand** | `brand/primary-soft` | `#E6F8F8` | Nền mục Sidebar active, banner thông báo nhẹ |
| **CTA** | `brand/cta` | `#5534EB` | Nút CTA chính (`Thêm vào giỏ hàng`, `Đặt hàng ngay`, `Gửi duyệt`, badge giỏ) |
| **CTA** | `brand/cta-hover` | `#4324D6` | Trạng thái Hover của nút CTA chính |
| **CTA** | `brand/cta-soft` | `#EEECFD` | Card nổi bật, công tắc `"Chế độ mô phỏng demo"` |
| **Text / Border** | `text/primary` / `text/secondary` / `border/default` | `#222222` / `#525B65` / `#E3E8EE` | Tiêu đề, mô tả phụ, viền thẻ/input/table |
| **Semantic Status** | Success / Warning / Danger / Info / Neutral | `#15803D` (`#DCFCE7`) / `#B45309` (`#FEF3C7`) / `#B91C1C` (`#FEE2E2`) / `#1D4ED8` (`#DBEAFE`) / `#475569` (`#F1F5F9`) | Huy hiệu trạng thái (StatusBadge) đồng nhất 4 phân hệ, cảnh báo đỏ `FailedFinal` & `DeliveryFailed` (3 lần) |
| **Typography** | Font chính / Code | `Plus Jakarta Sans` (hỗ trợ đủ dấu TV) / `JetBrains Mono` | `JetBrains Mono` CHỈ dùng bên trong Drawer xem payload JSON kỹ thuật |
| **Radius & Grid** | CTA Pill / Filter Pill / Input / Card | `999px` / `20px` / `10px` / `12px–14px` | Desktop `1440px` (12 cột, gutter `24px`); Mobile `390px` (4 cột, gutter `16px`) |

### 1.2. Nguyên tắc Giao diện Sạch (Clean UI & Academic Isolation)
1. **Không rò rỉ chi tiết nội bộ ra UI sản phẩm:** Tên bảng CSDL (`orders`, `production_orders`), mã học thuật (`FR-*`, `UC-*`) và bảng điều khiển giả lập lỗi KHÔNG hiển thị trực tiếp trên màn hình chính Storefront/Admin; mọi công cụ giả lập Mock Print Factory / Mock 3PL / IPN Webhook được gói gọn vào Drawer/Modal mở từ nút `"Chế độ mô phỏng demo"`.
2. **Tuân thủ `mockup-canvas` read-only ở P2:** P1 sở hữu màn hình chỉnh sửa (`offset_x`, `offset_y`, `scale`, `rotation_deg`), còn P2 chỉ hiển thị `mockup-canvas` ở chế độ xem & đổi màu/mặt in.
3. **Minh bạch pháp lý & chính sách tại điểm quyết định:** Đồng thuận NĐ 13/2023 ở bước Đăng ký; Cảnh báo chính sách đổi trả 7 ngày POD (không đổi ý/sai size) bằng checkbox bắt buộc ở Checkout (`S-P2-05`) và trên đầu form Yêu cầu đổi/trả (`S-P4-04`).

---

## 2. Ma trận Phân quyền Vai trò trên Figma (6 Personas / RBAC)

| Vai trò (Role Code) | Mô tả tác nhân | Route được phép truy cập | Route bị chặn (`HTTP 403`) | Trang đích mặc định sau đăng nhập |
|:---|:---|:---|:---|:---|
| **Guest** *(Khách vãng lai)* | Người xem chưa đăng nhập | `/`, `/shop`, `/products/:id`, `/track` (qua OTP) | `/cart`, `/checkout`, `/my-orders`, `/returns`, `/designer/*`, `/admin/*` | `/` (Home) |
| **Customer** (`CUSTOMER`) | Khách hàng đã đăng nhập | `/`, `/shop`, `/products/:id`, `/cart`, `/checkout`, `/payment/result`, `/my-orders`, `/track`, `/returns` | `/designer/*`, `/admin/*` | `/shop` |
| **Designer** (`DESIGNER`) | Nhà thiết kế mẫu P1 | `/designer/dashboard`, `/designer/upload`, `/designer/mockup`, `/designer/library`, `/designer/designs/:id` (+ xem Storefront) | `/admin/*` | `/designer/dashboard` |
| **Reviewer** (`REVIEWER`) | Kiểm duyệt viên bản quyền P3 & CSKH đổi trả P4 | `/admin/review`, `/admin/review/:id`, `/admin/returns` | `/admin/partners` (cấu hình secret), `/designer/upload` | `/admin/review` |
| **Ops** (`OPS`) | Nhân viên vận hành xưởng P3 & vận chuyển/tài chính P4 | `/admin/production`, `/admin/webhooks`, `/admin/shipments`, `/admin/returns`, `/admin/finance` | `/admin/partners` (sửa secret hệ thống) | `/admin/production` |
| **Admin** (`ADMIN`) | Quản trị viên toàn hệ thống | Toàn bộ `/admin/*` (bao gồm `/admin/catalog`, `/admin/partners`, Import Seed `FR-D-07`) | — | `/admin/production` |

---

## 3. Sơ đồ Màn hình (Sitemap) & Danh mục 25 Màn hình Figma (5 Pages)

```text
TeeCraft Figma Workspace
├── Page 0: 00_Design_System_&_Components (Tokens, Header, Footer, ProductCard, StatusBadge x14, mockup-canvas, Modals)
├── Page 1: P1_Designer_Portal (5 màn hình: S-P1-01 .. S-P1-05)
│   ├── /designer/dashboard        (S-P1-01: Tổng quan 6 trạng thái Design)
│   ├── /designer/upload (Step 1)  (S-P1-02: Upload & FileValidator 5 tiêu chí)
│   ├── /designer/upload (Step 2)  (S-P1-03: Mockup Convert Editor < 3s)
│   ├── /designer/upload (Step 3)  (S-P1-04: Giá bán, License & Gửi duyệt P3)
│   └── /designer/library          (S-P1-05: Thư viện, Lịch sử Version & Sửa sau Rejected/TakenDown)
├── Page 2: P2_Customer_Storefront (7 màn hình: S-P2-01 .. S-P2-07)
│   ├── /                          (S-P2-01: Trang chủ Hero sáng + Bộ sưu tập nổi bật)
│   ├── /shop                      (S-P2-02: Catalog ~500 mẫu, lọc danh mục/giá/màu/phôi, 24 mẫu/trang)
│   ├── /products/:id              (S-P2-03: Chi tiết + mockup-canvas read-only + Size Guide + Teaser [PHASE 2])
│   ├── /cart                      (S-P2-04: Giỏ hàng 1..99 + cảnh báo biến thể ngừng bán / TakenDown)
│   ├── /checkout                  (S-P2-05: Địa chỉ snapshot + Checkbox CS 7 ngày + Chọn VNPay/MoMo/VietQR)
│   ├── /payment/sandbox           (S-P2-06: Cổng thanh toán giả lập: Success / Failed / Timeout)
│   └── /payment/result            (S-P2-07: Kết quả IPN: order_code + Retry Failed / Đối soát Timeout)
├── Page 3: P3_Moderation_&_Fulfillment (5 màn hình: S-P3-01 .. S-P3-05)
│   ├── /admin/review              (S-P3-01: Hàng đợi kiểm duyệt: Tab Thiết kế P1 & Tab Đơn [PHASE 2])
│   ├── /admin/review/:id          (S-P3-02: Viewer Signed URL 15p + Checklist SHTT 5 tiêu chí + Approve/Reject/Takedown)
│   ├── /admin/production          (S-P3-03: Bảng ProductionOrder theo 8 trạng thái + Cảnh báo đỏ FailedFinal & DL-07)
│   ├── /admin/webhooks            (S-P3-04: Webhook Monitor: 4 attempts log, Manual Retry / Failover Drawer)
│   └── /admin/catalog-partners    (S-P3-05: Quản trị biến thể FR-F-12, Import Seed FR-D-07 & Cấu hình Partners)
└── Page 4: P4_After_Sales_&_Logistics (8 màn hình: S-P4-01 .. S-P4-08)
    ├── /my-orders                 (S-P4-01: Đơn của tôi + Trạng thái 11 bước + Nút Hủy khi < InProduction)
    ├── /track                     (S-P4-02: Cổng tra cứu OTP: order_code + Email + OTP 5p / Khóa 15p)
    ├── /track/:order_code         (S-P4-03: Timeline hợp nhất P3+P4 <=2s + Modal Hủy 2 pha REVOKE_ORDER)
    ├── /returns/new               (S-P4-04: Form Đổi/Trả <=7 ngày + Cảnh báo POD + Upload ReturnEvidence)
    ├── /returns                   (S-P4-05: Danh sách & Theo dõi hồ sơ đổi/trả)
    ├── /admin/shipments           (S-P4-06: Quản lý Vận đơn 3PL + Khai giá & Cảnh báo DeliveryFailed 3× G4)
    ├── /admin/returns             (S-P4-07: Duyệt Đổi/Trả: Evidence Signed URL 15p, Fault Party, Hoàn tiền VNPay)
    └── /admin/finance             (S-P4-08: Sổ cái Dòng tiền 4 bên Escrow T+7, Đối soát Xưởng/3PL & Payout Designer ngày 15)
```

---

## 4. 5 Luồng bấm Prototype Khép kín trên Figma (Click-Through Flows)

1. **Flow A — Luồng Vàng E2E (Happy Path MVP):**
   `S-P1-02 (Upload PNG >=300DPI)` → `S-P1-03 (Mockup <3s)` → `S-P1-04 (Gửi duyệt -> Submitted)` → `S-P3-01/02 (Reviewer Approve -> Design.Published)` → `S-P2-02/03 (Customer xem catalog & chọn size/màu)` → `S-P2-04/05 (Checkout + Tích CS 7 ngày)` → `S-P2-06/07 (VNPay Success -> Order.Approved actor=SYSTEM)` → `S-P3-03 (Acknowledged -> InProduction -> Packed)` → `S-P4-06 (3PL Delivered -> Order.Completed)` → `S-P4-02/03 (Track OTP 6 số -> Timeline <=2s)`.
2. **Flow B — Kiểm duyệt Từ chối (`Rejected`), Nộp lại `v2` & Hậu kiểm `TakenDown` (`DL-07`):**
   - Nhánh 1: `S-P3-02` Reviewer chọn `Reject` + nhập `reason_code = TRADEMARK_VIOLATION` → `S-P1-05` Designer thấy lý do → bấm `Tạo phiên bản mới v2` → quay lại `S-P1-02` (`Submitted`).
   - Nhánh 2: `S-P3-02` Reviewer/Admin bấm `Takedown` kèm `evidence_url` → Mẫu ẩn ngay khỏi `S-P2-02` (nếu khách còn trong giỏ `S-P2-04` bị chặn thanh toán); nếu có đơn đã `InProduction`/`Packed` (`DL-07`), bật thẻ cảnh báo sang `S-P4-07` để tạo `ReturnRequest (COPYRIGHT_TAKEDOWN / DESIGNER_TEECRAFT)` và hoàn tiền 100%.
3. **Flow C — Ngoại lệ Thanh toán & Giỏ hàng (P2):**
   - `S-P2-06` chọn `Failed` → `S-P2-07` hiển thị nút `Thanh toán lại` tạo lần `Payment` mới trên cùng `order_code`.
   - `S-P2-06` chọn `Timeout` → `S-P2-07` hiển thị `"Đang đối soát giao dịch"`, khóa nút bấm trả trùng cho tới khi IPN/Query trả kết quả cuối.
4. **Flow D — Sự cố Webhook (`FailedFinal`) & Hủy đơn 2 pha (`REVOKE_ORDER`):**
   - Tắt Mock Factory trong Drawer mô phỏng → `S-P3-03/04` hiển thị `Retrying (1..3)` → `FailedFinal` (Banner đỏ) → Ops mở Drawer xem 4 attempts `webhook_logs` → chọn `Manual Retry` hoặc `Failover xưởng dự phòng` (bắt buộc nhập ghi chú đối soát).
   - Khách bấm `Hủy đơn` ở `S-P4-01/03`: nhánh `200 OK` → `ProductionOrder.Revoked` & `Order.Canceled`; nhánh `409 ALREADY_PRINTING` → Modal báo `"Đơn hàng đang được in tại xưởng, không thể hủy"`, giữ nguyên tiến độ.
5. **Flow E — Ngoại lệ Hậu mãi P4 (OTP Lockout, 3PL Fail 3× G4 & Return Reject/Refund):**
   - `S-P4-02` nhập sai OTP 5 lần → chuyển màn hình khóa 15 phút (`Locked`).
   - `S-P4-06` mô phỏng 3PL giao thất bại 3 lần → Banner đỏ G4, Ops gán `fault_party = CUSTOMER` (hoàn kho đóng đơn) hoặc `CARRIER` (giao lại/hoàn tiền).
   - `S-P4-04` chọn `BUYER_REMORSE` / `WRONG_SIZE_BY_CUSTOMER` → cảnh báo chính sách; nếu vẫn gửi, `S-P4-07` Ops bấm `Reject` kèm `reject_reason` → `Closed`; nếu lỗi in (`PRINT_DEFECT`), bấm `Approve Refund` → `IPaymentRefundPort` → `Refunded` → `Closed`.

---

## 5. Khóa Nhãn Trạng thái (Status Badges), Thông báo Lỗi & Ranh giới `[PHASE 2]`

### 5.1. Bảng Ánh xạ Chính xác 14 Đối tượng Trạng thái → Badge UI Tiếng Việt
| Đối tượng | Enum Chuẩn Hệ thống (Exact Case) | Nhãn hiển thị UI Figma | Màu Badge |
|:---|:---|:---|:---:|
| **Design (P1)** | `Draft` \| `Submitted` \| `UnderReview` \| `Published` \| `Rejected` \| `TakenDown` | Bản nháp \| Chờ duyệt \| Đang kiểm duyệt \| Đang bán \| Từ chối \| Đã gỡ (SHTT) | Neutral \| Info \| Warning \| Success \| Danger \| Danger |
| **Order (P2/P3/P4)** | `Created` \| `PendingPayment` \| `PendingApproval` \| `Approved` \| `Rejected` \| `InProduction` \| `Packed` \| `Shipping` \| `Completed` \| `Canceled` \| `Refunded` | Mới tạo \| Chờ thanh toán \| Chờ duyệt `[PHASE 2]` \| Đã duyệt \| Từ chối `[PHASE 2]` \| Đang in \| Đã đóng gói \| Đang giao \| Hoàn tất \| Đã hủy \| Đã hoàn tiền | Neutral \| Warning \| Info \| Success \| Danger \| Info \| Info \| Info \| Success \| Neutral \| Neutral |
| **Payment (P2)** | `Pending` \| `Success` \| `Failed` \| `Timeout` \| `Refunded` | Đang chờ \| Thành công \| Thất bại \| Chờ đối soát \| Đã hoàn tiền | Warning \| Success \| Danger \| Warning \| Neutral |
| **Approval (P3)** | `Pending` \| `Approved` \| `Rejected` | Chờ duyệt \| Đã duyệt \| Từ chối | Warning \| Success \| Danger |
| **ApprovalLog (P3)** | `SUBMITTED` \| `APPROVED` \| `REJECTED` \| `RESUBMITTED` \| `TAKEDOWN` | Gửi duyệt \| Đã duyệt \| Từ chối \| Nộp lại \| Gỡ mẫu (SHTT) | Info \| Success \| Danger \| Warning \| Danger |
| **ProductionOrder (P3)** | `Pending` \| `Sending` \| `Acknowledged` \| `Retrying` \| `FailedFinal` \| `InProduction` \| `Packed` \| `Revoked` | Chờ gửi xưởng \| Đang gửi \| Xưởng đã nhận \| Đang thử lại (1..3) \| Lỗi đẩy xưởng (Cảnh báo đỏ) \| Đang in \| Đã đóng gói \| Đã thu hồi | Neutral \| Info \| Info \| Warning \| Danger \| Info \| Success \| Neutral |
| **WebhookLog (P3)** | `Pending` \| `Success` \| `Failed` \| `PendingRetry` | Đang chờ \| Thành công \| Thất bại \| Chờ retry 5p | Neutral \| Success \| Danger \| Warning |
| **Shipment (P4)** | `Created` \| `PickedUp` \| `InTransit` \| `Delivered` \| `DeliveryFailed` | Đã tạo vận đơn \| Đã lấy hàng \| Đang vận chuyển \| Giao thành công \| Giao thất bại (1..3) | Neutral \| Info \| Info \| Success \| Danger |
| **ReturnRequest (P4)** | `Submitted` \| `UnderReview` \| `Approved` \| `Rejected` \| `RefundPending` \| `Refunded` \| `Closed` | Mới gửi \| Đang xét duyệt \| Đã duyệt \| Từ chối \| Đang hoàn tiền \| Đã hoàn tiền \| Đã đóng | Info \| Warning \| Success \| Danger \| Warning \| Success \| Neutral |
| **Refund (P4)** | `Processing` \| `Succeeded` \| `Failed` | Đang hoàn tiền \| Hoàn tiền thành công \| Hoàn tiền lỗi | Warning \| Success \| Danger |
| **TrackingRequest (P4)** | `OTPSent` \| `Verified` \| `Locked` | Đã gửi OTP (5p) \| Đã xác thực \| Tạm khóa 15p | Info \| Success \| Danger |
| **FinancialLedger (P4)** | `ON_HOLD` \| `AVAILABLE` \| `SETTLED` \| `CANCELED` | Đang giữ Escrow (7 ngày) \| Khả dụng chi trả \| Đã quyết toán \| Đã hủy | Warning \| Info \| Success \| Neutral |
| **DesignerPayout (P4)** | `Pending` \| `Processing` \| `Paid` \| `RolledOver` \| `Failed` | Chờ kỳ chi trả \| Đang chuyển \| Đã thanh toán \| Cộng dồn kỳ sau \| Chuyển lỗi | Neutral \| Info \| Success \| Warning \| Danger |
| **PartnerSettlement (P4)** | `Draft` \| `Reconciling` \| `Approved` \| `Settled` | Bản nháp \| Đang đối soát \| Đã duyệt \| Đã quyết toán | Neutral \| Warning \| Info \| Success |

*(Cảnh báo nghiêm ngặt khi thiết kế Figma: Chỉ dùng đúng 8 trạng thái chuẩn của `ProductionOrder` và 6 trạng thái chuẩn của `Design`, tuyệt đối không tự thêm nhãn trạng thái ngoài Từ điển.)*

### 5.2. Danh mục Thông báo Lỗi & Cảnh báo Chuẩn trên UI
- **P1 Upload (`UC-D03`):** `"Định dạng không hợp lệ (chỉ hỗ trợ PNG nền trong suốt hoặc SVG)"` • `"Dung lượng vượt quá 20 MB"` • `"Chất lượng in chưa đạt chuẩn (tối thiểu 2400×2400 px và 300 DPI)"` • `"Tệp thiết kế đã tồn tại trên hệ thống (trùng SHA-256)"`.
- **P2 Checkout (`UC-C05`):** `"Sản phẩm trong giỏ vừa bị gỡ hoặc tạm ngưng bán, vui lòng cập nhật giỏ hàng"` • `"Vui lòng xác nhận Chính sách đổi trả POD 7 ngày trước khi thanh toán"` • `"Giao dịch đang chờ đối soát, không thể tạo giao dịch mới lúc này"`.
- **P3 Review & Webhook (`UC-F01..08`):** `"Liên kết xem ảnh gốc (Signed URL 15 phút) đã hết hạn — Bấm Làm mới liên kết"` • `"CẢNH BÁO ĐỎ: Lệnh sản xuất thất bại sau 3 lần retry (FailedFinal) — Cần Ops đối soát"` • `"Không thể hủy đơn do xưởng đã đưa lên chuyền in (409 ALREADY_PRINTING)"`.
- **P4 Track & Return (`UC-C06`, `UC-C08`):** `"Mã OTP đã hết hạn sau 5 phút"` • `"Bạn đã nhập sai OTP 5 lần. Tra cứu bị khóa tạm thời trong 15 phút"` • `"Đã quá thời hạn 7 ngày hỗ trợ đổi/trả kể từ ngày nhận hàng"` • `"Lưu ý: Áo thun in theo yêu cầu (POD) không hỗ trợ đổi trả vì lý do không vừa ý hoặc chọn nhầm size"`.

### 5.3. Ranh giới `[PHASE 2]` bắt buộc gắn nhãn trên Figma
1. **`UC-C09 / FR-C-11 [PHASE 2]`:** Nút `"Tải ảnh cá nhân lên áo"` trên PDP (`S-P2-03`) và tab `"Đơn chờ duyệt ảnh cá nhân"` trên `/admin/review` (`S-P3-01`) phải gắn badge **`[PHASE 2]`** (mặc định tắt/preview ở luồng MVP Core).
2. **Các hạng mục `[PHASE 2]` khác (không dựng luồng xử lý thật trong MVP):** Khôi phục mẫu `TakenDown` (Counter-Notice), kết nối API thật GHN/GHTK thay `Mock3PLAdapter`, tự động bắn lệnh tái sản xuất `REPRINT` sang P3, chuyển khoản ngân hàng tự động cho Designer Payout và Chatbot RAG / AI Pre-screen bản quyền.
