import type { DesignStatus, DesignStatusCode } from "./design";
import type { ReturnStatus } from "./return-request";

export const ORDER_STATUSES = [
  "Mới tạo",
  "Chờ thanh toán",
  "Chờ duyệt [PHASE 2]",
  "Đã duyệt",
  "Từ chối [PHASE 2]",
  "Đang in",
  "Đã đóng gói",
  "Đang giao",
  "Hoàn tất",
  "Đã hủy",
  "Đã hoàn tiền",
] as const;

export const DESIGN_STATUS_CODE_MAP: Record<DesignStatus, DesignStatusCode> = {
  "Bản nháp": "Draft",
  "Chờ duyệt": "Submitted",
  "Đang kiểm duyệt": "UnderReview",
  "Đang bán": "Published",
  "Từ chối": "Rejected",
  "Đã gỡ (SHTT)": "TakenDown",
};

export const designStatusClass = (status: DesignStatus) => {
  switch (status) {
    case "Đang bán":
      return "success";
    case "Chờ duyệt":
      return "info";
    case "Đang kiểm duyệt":
      return "pending";
    case "Từ chối":
    case "Đã gỡ (SHTT)":
      return "danger";
    default:
      return "draft";
  }
};

export const returnStatusClass = (status: ReturnStatus) => {
  switch (status) {
    case "Đã duyệt":
    case "Đã hoàn tiền":
      return "status-ok";
    case "Đang xét duyệt":
    case "Đang hoàn tiền":
      return "status-warn";
    case "Từ chối":
      return "status-fail";
    case "Mới gửi":
      return "status-info";
    default:
      return "status-neutral";
  }
};
