# BÁO CÁO THAM CHIẾU & BENCHMARK 5 WEBSITE POD THÀNH CÔNG — PHÂN HỆ P4
**Dự án:** TeeCraft – Hệ thống TMĐT B2C Print-on-Demand (POD)
**Phân hệ:** P4 – Giao hàng, Tra cứu OTP, Đổi trả–Hoàn tiền & Hạch toán Dòng tiền 4 bên (After-sales, Logistics & Ledger)
**Sinh viên thực hiện:** Nguyễn Đức Duy (MSSV: 24520385) | **GVHD:** ThS. Trịnh Trọng Tín
**Ngày truy cập & đối chiếu:** 03/12/2026 *(Bổ sung kiểm chứng đối chiếu công khai: 06/12/2026)*

> Thực hiện theo **Phần E (Tìm nguồn tham khảo và Benchmark)** trong Biên bản chốt 18/11/2026 và yêu cầu tham chiếu website POD thành công (ưu tiên doanh nghiệp/nền tảng POD Việt Nam, kết hợp chuẩn B2C & Fulfillment quốc tế: **Coolmate/CoolXPrint, Printway, BurgerPrints, Redbubble, Printful**, chuẩn 3PL **GHN/GHTK**, **VNPay Refund API v2.1.0**, **Nghị định 13/2023/NĐ-CP** và **Luật Bảo vệ quyền lợi người tiêu dùng 2023**).

## 1. Danh sách 5 Website POD thành công được chọn làm chuẩn tham chiếu
| STT | Website POD | Thị trường / Vai trò | Mức độ (Phần E) | Liên kết tham chiếu |
|---|---|---|---|---|
| 1 | **Coolmate / CoolXPrint (CXP)** | Thương hiệu D2C & dịch vụ in áo theo yêu cầu hàng đầu tại **Việt Nam** | **Mức 2** (Giao diện tra cứu OTP & chính sách loại trừ hàng in theo yêu cầu) | https://www.coolmate.me/order-tracking ; https://www.coolmate.me/return ; https://www.coolmate.me/page/chinh-sach-doi-tra |
| 2 | **Printway** | Nền tảng POD Fulfillment do người **Việt Nam** sáng lập, vận hành mạng lưới xưởng VN–US–EU | **Mức 1 + Mức 2** (Chính sách Hold 12h, khóa hủy `In production`, khiếu nại & hoàn tiền 3 ngày làm việc) | https://printway.io/ |
| 3 | **BurgerPrints** | Nền tảng POD Fulfillment gốc **Việt Nam** phục vụ hàng nghìn seller toàn cầu | **Mức 1 + Mức 2** (Vòng đời đơn, *ProActive Tracking*, *Return to Sender* & phân định lỗi) | https://burgerprints.com/ ; https://burgerprints.com/fulfillment-policy/ ; https://burgerprints.com/terms-of-service/ |
| 4 | **Redbubble** | Sàn TMĐT B2C POD lớn hàng đầu **thế giới** (được gợi ý trực tiếp trong Mục E3 của nhóm) | **Mức 2 + Dòng tiền Artist** (*Where's my order?*, hủy 2h, đổi trả 30 ngày, *Artist Margin & Monthly Payout* ngày 15) | https://www.redbubble.com/ ; https://help.redbubble.com/ |
| 5 | **Printful** | Nền tảng POD Fulfillment chuẩn mực **quốc tế** (kiến trúc *Wallet*, kho hoàn *RTS 30 ngày* & quy tắc bồi hoàn) | **Mức 1 + Dòng tiền Fulfillment** (Khiếu nại 30 ngày kèm ảnh, lưu kho sai địa chỉ 30 ngày thu phí reship, ví đối soát) | https://www.printful.com/policies/returns ; https://www.printful.com/faq |

### Nguồn kỹ thuật & pháp lý Việt Nam bổ trợ cho P4
- **Giao Hàng Nhanh (GHN) & Giao Hàng Tiết Kiệm (GHTK) Webhook API & Chính sách bồi thường:**
  - Quy trình giao tối đa **3 lần thất bại** trước khi lưu kho / chuyển hoàn (`waiting_to_return`), webhook yêu cầu phản hồi `200 OK`.
  - **Quy tắc bồi thường thực tế (GHN):** Đối với bưu gửi **không khai giá trị (không mua bảo hiểm) hoặc thiếu hóa đơn/chứng từ hợp lệ**, GHN chỉ bồi thường tối đa **04 (bốn) lần cước phí dịch vụ** (VD: cước `30.000đ` -> đền tối đa `120.000đ`, không đủ bù giá trị áo `250.000đ`). Do đó TeeCraft thiết kế trường `shipments.insured_value` để tự động bật khai giá với đơn giá trị `> 4 × cước phí` và lập quỹ dự phòng chênh lệch `CARRIER` claim.
- **VNPay Refund API v2.1.0 (`https://sandbox.vnpayment.vn/apis/`):**
  - Giao thức `vnp_Command="refund"`, `vnp_Version="2.1.0"`, `vnp_RequestId` chống lặp trong ngày (TeeCraft nâng thành `UNIQUE` toàn cục bằng UUID), `vnp_TransactionType` (`"02"` Hoàn toàn phần / `"03"` Hoàn một phần), `vnp_Amount` bắt buộc **nhân 100**, chữ ký `HMAC-SHA512` (`vnp_SecureHash`), mã phản hồi `"00"`. Lưu ý thực tế: phí giao dịch cổng thanh toán gốc không được hoàn lại khi phát sinh refund.
- **Luật Bảo vệ quyền lợi người tiêu dùng 2023 (Luật số 19/2023/QH15, hiệu lực 01/07/2024) — Điều 37 & Điều 38:**
  - **Khoản 1 Điều 37 (Giao dịch từ xa):** Bắt buộc tổ chức/cá nhân kinh doanh cung cấp **chính xác và đầy đủ** trước khi giao kết các thông tin về: định danh doanh nghiệp, chi tiết sản phẩm, chi phí giao hàng, **điều kiện & phương thức đổi/trả**, **quy trình xử lý đổi/trả hoặc chấm dứt hợp đồng**.
  - **Khoản 3 Điều 38:** Nếu bên bán **cung cấp không chính xác hoặc không đầy đủ** thông tin tại Điều 37 (mập mờ điều kiện không nhận đổi ý), người tiêu dùng có quyền **đơn phương chấm dứt hợp đồng trong vòng 30 ngày** mà không phải trả bất kỳ chi phí nào và được hoàn trả tiền trong 30 ngày. Vì vậy TeeCraft bắt buộc hiển thị tóm tắt Chính sách POD & checkbox đồng thuận (`orders.policy_version`, `orders.policy_accepted_at`) ngay trước bước thanh toán (`FR-C-06`).
- **Nghị định 13/2023/NĐ-CP:** Bảo vệ dữ liệu cá nhân (`consent_nd13_at`), băm OTP (`otp_hash`), che PII (`recipient_masked`) trong thông báo & log.

## 2.1. Nguồn 1: Coolmate / CoolXPrint (Việt Nam) — Mức 2
### Quy trình quan sát được
| Bước | Tác nhân | Đầu vào | Đầu ra |
|---|---|---|---|
| Bước 1 – Truy cập cổng hậu mãi | Customer | URL `/order-tracking` hoặc `/return` | Form nhập thông tin tra cứu / đổi trả |
| Bước 2 – Nhập định danh đơn hàng | Customer | Mã đơn hàng + Số điện thoại mua hàng | Yêu cầu xác thực OTP |
| Bước 3 – Xác thực OTP bảo mật | Hệ thống Coolmate | SĐT khớp đơn hàng (hoặc phiên CoolClub) | Mã OTP gửi SĐT -> Xác nhận danh tính hợp lệ |
| Bước 4 – Phân loại sản phẩm & Điều kiện | Hệ thống / CSKH | Loại sản phẩm (hàng trơn vs CoolXPrint POD) | Hàng thường: đổi tự do 60 ngày; **CoolXPrint in theo yêu cầu: thuộc danh mục ngoại lệ không áp dụng đổi trả 60 ngày**, chỉ bảo hành/đổi/hoàn nếu lỗi SX hoặc sai ma-két |
| Bước 5 – Thu hồi & Xử lý 3PL 2 chiều | 3PL / CoolReturn | Yêu cầu đổi trả hợp lệ | Shipper đến tận nơi thu hồi/giao đổi trong 2–5 ngày làm việc |
| Bước 6 – Hoàn tiền qua tài khoản | Kế toán / Payment | Xác nhận thu hồi/lỗi thành công | Hoàn tiền về tài khoản khách hàng (trong 24h làm việc sau xác nhận) |

- **Điểm áp dụng vào P4:** OTP Gate (`FR-C-08`, `S5`, `tracking_requests`); tách bạch hàng in theo yêu cầu không nhận đổi ý (`Mục 2.5`, `UC-C08`); quy trình 2 bước duyệt trước rồi mới xác nhận `Refunded` qua Payment (`S6`). Khác biệt: TeeCraft dùng **Email + Mã đơn** gửi OTP 5 phút (sai >= 5 lần khóa 15p) để tối ưu chi phí SMS giai đoạn MVP.

## 2.2. Nguồn 2: Printway (Việt Nam – Toàn cầu) — Mức 1 + Mức 2
### Quy trình quan sát được
| Bước | Tác nhân | Đầu vào | Đầu ra |
|---|---|---|---|
| Bước 1 – Tiếp nhận & Hold 12 giờ | Hệ thống Printway | Đơn hàng thanh toán thành công | Trạng thái `Draft / Waiting Approval` (cửa sổ mặc định 12h trước khi đẩy xưởng) |
| Bước 2 – Kiểm tra điều kiện Hủy đơn | Seller / Hệ thống | Yêu cầu hủy + Trạng thái đơn hiện tại | Nếu chưa vào `In production` -> hủy trực tiếp |
| Bước 3 – Chặn hủy khi đang in / đã gửi | CSKH / Xưởng in | Đơn ở `In production` hoặc `Shipped` | `In production`: không tự hủy được (phải liên hệ CSKH kiểm tra xưởng); `Shipped`: cấm hủy |
| Bước 4 – Xuất xưởng & Cấp mã vận đơn | Printway Fulfillment | Đơn đóng gói xong | Cập nhật `Shipped` và đồng bộ `tracking_number` |
| Bước 5 – Giám sát ngoại lệ giao vận | Hệ thống / Support | Dữ liệu tracking hãng vận chuyển | Cảnh báo mất hàng/bất thường khi quá ngưỡng |
| Bước 6 – Khiếu nại, Bằng chứng & Hoàn tiền | Seller / Support | Khiếu nại trong **10 ngày làm việc** + ảnh lỗi bắt buộc | Duyệt in lại miễn phí hoặc hoàn tiền về phương thức gốc trong **3 ngày làm việc** |

- **Điểm áp dụng vào P4:** Ranh giới hủy `< InProduction` phối hợp 2 pha với P3 (`FR-C-09`, `UC-C07`, `S7`); bắt buộc thực thể bằng chứng `ReturnEvidence` (`UC-C08`, `return_evidences`); cảnh báo bất thường giao vận (`FR-F-08`). Khác biệt: TeeCraft là B2C nội địa nên rút cửa sổ khiếu nại thành **7 ngày lịch**, thay hold cứng 12h bằng kiểm tra API `REVOKE_ORDER` thực tế từ P3.

## 2.3. Nguồn 3: BurgerPrints (Việt Nam – Toàn cầu) — Mức 1 + Mức 2
### Quy trình quan sát được
| Bước | Tác nhân | Đầu vào | Đầu ra |
|---|---|---|---|
| Bước 1 – Chuỗi trạng thái trước giao | BurgerPrints OMS | Đơn thanh toán (`Placed`) | Chuyển `In Review` -> `Processed` (đang sản xuất tại xưởng) |
| Bước 2 – Bàn giao 3PL & ProActive Tracking | BurgerPrints / 3PL | Đơn sản xuất xong | Chuyển `Shipped`, cấp Tracking ID và theo dõi chủ động qua *ProActive Tracking* |
| Bước 3 – Kiểm tra ngoại lệ *Return to Sender* | 3PL / Support | Đơn giao thất bại bị hoàn trả | Đối chiếu thông tin địa chỉ khách hàng lưu trên hệ thống |
| Bước 4 – Phân định bên chịu lỗi (*Fault Party*) | Operations / Support | Địa chỉ đúng vs Địa chỉ sai/khách từ chối | Địa chỉ đúng mà 3PL/hệ thống lỗi -> sản xuất bù; **sai địa chỉ/khách từ chối -> không miễn phí gửi lại hoặc hoàn tiền** |
| Bước 5 – Tiếp nhận Ticket lỗi sản xuất | Seller / Ticket System | Order ID + mô tả + ảnh lỗi | Thẩm định lỗi chất lượng từ phía xưởng in |
| Bước 6 – Giải quyết *Reprint* hoặc *Refund to Wallet* | Operations | Yêu cầu hợp lệ | **Không nhận hàng hoàn vật lý từ khách cuối**; in lại miễn phí hoặc hoàn tiền vào ví BurgerPrints |

- **Điểm áp dụng vào P4:** Thuộc tính `fault_party` (`FACTORY`, `CARRIER`, `DESIGNER_TEECRAFT`, `CUSTOMER`), quy tắc sau 3 lần giao thất bại (Chốt G4), `resolution_type` (`REFUND`/`REPRINT`) không bắt buộc hoàn áo lỗi vật lý từ khách cuối.

## 2.4. Nguồn 4: Redbubble (B2C POD Quốc tế) — Mức 2 + Dòng tiền Artist
### Quy trình quan sát được
| Bước | Tác nhân | Đầu vào | Đầu ra |
|---|---|---|---|
| Bước 1 – Xác nhận & Cửa sổ tự hủy 2 giờ | Redbubble / Customer | Thanh toán thành công | Email xác nhận kèm nút tự hủy trong **2 giờ** -> hủy lúc này **Artist không nhận margin** |
| Bước 2 – Khóa hủy khi đẩy xưởng | Hệ thống Redbubble | Hết 2 giờ | Đơn đẩy xưởng thứ 3, nút hủy biến mất |
| Bước 3 – Tự tra cứu (*Where's my order?*) | Customer | Link Help Center / Email | Xem tiến trình sản xuất -> vận chuyển |
| Bước 4 – Cổng Đổi/Trả 30 ngày & Bằng chứng | Customer | Mã đơn + Email + ảnh | Trong 30 ngày từ ngày giao dự kiến |
| Bước 5 – Hoàn tiền & Tác động Margin | Redbubble / Gateway | Yêu cầu được duyệt | Hoàn về nguồn thanh toán gốc trong 5–10 ngày làm việc; **nếu hoàn sau khi đã giao, sàn tự gánh chi phí, giữ nguyên Artist Margin** (trừ vi phạm bản quyền) |
| Bước 6 – Chu kỳ chi trả Artist (*Payout Cycle*) | Hệ thống Tài chính | Đơn đã in & xuất xưởng (`Payable`) | Chốt đầu tháng, **giải ngân vào ngày 15 hàng tháng** khi đạt ngưỡng tối thiểu **$10** (không đủ thì cộng dồn `RolledOver`) |

- **Điểm áp dụng vào P4:** Cổng self-service Mã đơn + Email; tách `FULL` vs `PARTIAL` refund; đặc biệt áp dụng **Chu kỳ Payout Designer ngày 15 hàng tháng** + cơ chế ngưỡng tối thiểu (`RolledOver` nếu chưa đạt `200.000đ`) vào bảng `designer_payouts`, kết hợp **Escrow Hold 7 ngày** sau `delivered_at` để kiểm soát rủi ro dòng tiền tại thị trường Việt Nam.

## 2.5. Nguồn 5: Printful (POD Fulfillment Quốc tế) — Mức 1 + Kho hoàn RTS & Wallet
### Quy trình quan sát được
| Bước | Tác nhân | Đầu vào | Đầu ra |
|---|---|---|---|
| Bước 1 – Báo lỗi sản xuất/vận chuyển 30 ngày | Merchant / Customer | Ảnh/video toàn sản phẩm bị lỗi trong **30 ngày** từ `delivered_at` | Printful chịu 100% chi phí: **in lại & gửi lại miễn phí** hoặc hoàn vào **Printful Wallet** (không cần trả hàng lỗi) |
| Bước 2 – Xử lý sai địa chỉ / không nhận (*Unclaimed RTS*) | 3PL / Kho Printful | Hàng bị hoàn về cơ sở Printful | Printful **lưu kho miễn phí tối đa 30 ngày** để chờ cập nhật địa chỉ |
| Bước 3 – Thu phí gửi lại lần 2 (*Reshipment Fee*) | Merchant / Printful Wallet | Địa chỉ mới được xác nhận | Người mua/merchant **tự chịu cước gửi lại lần 2** (`reship_fee`), hệ thống trừ qua phương thức thanh toán/ví |
| Bước 4 – Thanh lý sau 30 ngày không nhận | Kho Printful | Quá 30 ngày kể từ ngày hoàn kho | Hàng được **quyên góp từ thiện / thanh lý** và **không hoàn tiền** |
| Bước 5 – Từ chối đổi ý (*Buyer's Remorse*) | Chính sách Printful | Yêu cầu đổi size/đổi ý | Từ chối hoàn/đổi vì hàng in riêng (trừ trường hợp luật địa phương bắt buộc như Brazil 7 ngày) |

- **Điểm áp dụng vào P4:** Chuẩn hóa quy trình lưu kho **30 ngày** & thu **`reship_fee`** trên bảng `shipments` cho trường hợp giao thất bại 3 lần do lỗi khách (`fault_party = CUSTOMER`, Chốt G4), hoàn thiện đối soát công nợ qua `partner_settlements` và sổ cái `financial_ledger_entries`.

## 3. Benchmark Matrix tổng hợp (5 Nguồn POD + Chuẩn Kỹ thuật/Pháp lý VN)
| Nguồn | Trọng tâm tham chiếu | Điểm áp dụng trực tiếp vào TeeCraft P4 (35 bảng) | Điều chỉnh phù hợp B2C Việt Nam |
|---|---|---|---|
| **Coolmate / CoolXPrint** (`coolmate.me`) | OTP Gate & loại trừ hàng đặt in | `tracking_requests` OTP Gate (`FR-C-08`); tách chính sách POD không đổi ý (`Mục 2.5`) | Dùng Email OTP 5 phút (miễn phí SMS MVP) và hạn 7 ngày chung cho áo POD |
| **Printway** (`printway.io`) | Ranh giới hủy & ảnh bằng chứng | Hủy `< InProduction` 2 pha (`FR-C-09`, `UC-C07`); bắt buộc `ReturnEvidence` | Rút hạn khiếu nại từ 10 ngày làm việc (B2B) xuống 7 ngày lịch (B2C nội địa) |
| **BurgerPrints** (`burgerprints.com`) | *Fault Party* & *Return-to-Sender* | `fault_party` (`FACTORY`, `CARRIER`, `DESIGNER_TEECRAFT`, `CUSTOMER`); không thu hồi áo lỗi SX | Số hóa thành State Machine + `financial_ledger_entries` thay cho ticket thủ công |
| **Redbubble** (`redbubble.com`) | *Where's my order?* & Payout Artist | `FULL`/`PARTIAL` refund; bảng `designer_payouts` chi trả **ngày 15 hàng tháng** & `RolledOver` | Thêm **Escrow Hold 7 ngày** sau giao & **Clawback** nếu vi phạm bản quyền `DL-07` |
| **Printful** (`printful.com`) | Lưu kho RTS 30 ngày & *Reship Fee* | `shipments.reship_fee`; lưu kho tối đa 30 ngày khi `CUSTOMER` sai địa chỉ/bom hàng | Áp dụng cho kịch bản G4 (giao fail 3 lần do khách), thu cước gửi lại lần 2 |
| **GHN / GHTK + VNPay v2.1.0 + Luật BVQLNTD 2023** | Bồi thường `4×` cước, Refund ID & Đ.37–38 | `shipments.insured_value` (đơn `> 4× cước`); `refunds.idempotency_key` (`vnp_RequestId`); checkbox checkout Đ.37–38 | Bắt buộc trả trước 100% (Prepaid, không COD) để bảo vệ dòng tiền xưởng & sàn |
