const ENUM_LABELS: Record<string, string> = {
  PRINT_DEFECT: "Lỗi in ấn / lệch khung",
  LOW_PRINT_QUALITY: "Chất lượng in chưa đạt",
  WRONG_ITEM_SIZE_COLOR: "Giao sai mẫu hoặc kích cỡ",
  FABRIC_DAMAGE: "Hư hỏng vải / vận chuyển",
  WRONG_SIZE_BY_CUSTOMER: "Khách đổi ý / chọn nhầm size",
  COPYRIGHT_TAKEDOWN: "Gỡ mẫu do vi phạm bản quyền",
  AVAILABLE: "Sẵn sàng chi trả",
  ON_HOLD: "Đang đối soát (7 ngày)",
  PAID: "Đã chi trả",
  REFUNDED: "Đã hoàn tiền",
  REFUND: "Hoàn tiền",
  REPRINT: "In lại miễn phí",
  FACTORY: "Xưởng in",
  CARRIER: "Đơn vị vận chuyển",
  CUSTOMER: "Khách hàng",
  PLATFORM: "Sàn TeeCraft",
  MOCK_3PL: "TeeCraft Express",
  GHN: "Giao Hàng Nhanh",
  GHTK: "Giao Hàng Tiết Kiệm",
  PARTNER_PACKED: "Xưởng đã đóng gói",
  PARTNER_INPRODUCTION: "Xưởng đang sản xuất",
  PARTNER_ACKNOWLEDGED: "Xưởng đã tiếp nhận",
  CREATE_PRODUCTION_ORDER: "Gửi lệnh sản xuất",
  REVOKE_ORDER: "Yêu cầu thu hồi đơn",
  "partner.status.packed": "Xưởng báo đã đóng gói",
  "partner.status.inproduction": "Xưởng báo đang sản xuất",
  "partner.status.acknowledged": "Xưởng xác nhận tiếp nhận",
};

export function shortId(raw?: string | null, maxLen = 12): string {
  const val = (raw || "").trim();
  if (!val) return "—";
  if (val.length <= maxLen) return val;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(val)) {
    return `#${val.slice(0, 8).toUpperCase()}`;
  }
  return `${val.slice(0, maxLen - 1)}…`;
}

export function shortFileName(raw?: string | null, maxLen = 22): string {
  const val = (raw || "").trim();
  if (!val) return "Chưa có tệp";
  const base = val.split("/").pop() || val;
  if (base.length <= maxLen) return base;
  const dotIdx = base.lastIndexOf(".");
  if (dotIdx > 0 && base.length - dotIdx <= 6) {
    const ext = base.slice(dotIdx);
    const keep = Math.max(6, maxLen - ext.length - 1);
    return `${base.slice(0, keep)}…${ext}`;
  }
  return `${base.slice(0, maxLen - 1)}…`;
}

export function humanizeStatusOrEnum(raw?: string | null): string {
  const val = (raw || "").trim();
  if (!val) return "—";
  if (ENUM_LABELS[val]) return ENUM_LABELS[val];
  const upper = val.toUpperCase();
  if (ENUM_LABELS[upper]) return ENUM_LABELS[upper];
  return val;
}

export function cleanTimelineNote(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .replace(/^\[(SHIPMENT|PRODUCTION|SYSTEM|CALLBACK|3PL_WEBHOOK)\]\s*/i, "")
    .replace(/MOCK_3PL|Mock 3PL|\b3PL\b/gi, "đơn vị vận chuyển")
    .replace(/Mock Factory|CoolXPrint \(Mock Factory\)|COOLXPRINT|Xưởng in TeeCraft TP\.HCM/gi, "Xưởng in Sài Gòn Print")
    .replace(/\bXưởng\s+(?=Xưởng\b)/gi, "")
    .replace(/\b(?:tới\s+)?xưởng\s+Xưởng\b/gi, "tới Xưởng")
    .replace(/Xưởng in Dự phòng InNhanhSG|INNHANHSG/gi, "Xưởng in Thủ Đức")
    .replace(/\(HMAC-SHA256 hợp lệ\)|HMAC-SHA256|HMAC/gi, "đã xác thực")
    .replace(/\bPendingPayment\b/g, "Chờ thanh toán")
    .replace(/\bCreated\b/g, "Đã tạo đơn hàng")
    .replace(/\bApproved\b/g, "Đã duyệt đơn")
    .replace(/\bPending\b/g, "Chờ gửi xưởng in")
    .replace(/\bSending\b/g, "Đang gửi lệnh sản xuất")
    .replace(/\bRetrying\b/g, "Đang thử gửi lại xưởng")
    .replace(/\bFailedFinal\b/g, "Gửi xưởng thất bại")
    .replace(/\bRevoked\b/g, "Đã thu hồi lệnh in")
    .replace(/\bInProduction\b/g, "Đang sản xuất")
    .replace(/\bAcknowledged\b/g, "Đã tiếp nhận")
    .replace(/\bPacked\b/g, "Đã đóng gói")
    .replace(/\bShipping\b/g, "Đang giao hàng")
    .replace(/\bCompleted\b/g, "Hoàn tất")
    .replace(/\bCanceled\b/g, "Đã hủy")
    .replace(/\bRefunded\b/g, "Đã hoàn tiền")
    .replace(/\bDelivered\b/g, "Đã giao hàng")
    .replace(/\bPickedUp\b/g, "Đã lấy hàng")
    .replace(/\bDeliveryFailed\b/g, "Giao chưa thành công")
    .trim();
}

export function cleanPartnerName(raw?: string | null): string {
  return (raw || "")
    .replace(/\s*\(Mock Factory\)/gi, "")
    .replace(/Xưởng in\s+(?:COOLXPRINT|CoolXPrint|TeeCraft TP\.HCM)/gi, "Xưởng in Sài Gòn Print")
    .replace(/Mock Factory|COOLXPRINT|CoolXPrint|TeeCraft TP\.HCM/gi, "Xưởng in Sài Gòn Print")
    .replace(/Xưởng in Dự phòng InNhanhSG|InNhanhSG/gi, "Xưởng in Thủ Đức")
    .trim();
}
