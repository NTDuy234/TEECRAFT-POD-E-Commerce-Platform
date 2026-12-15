import type { FaultParty } from "./finance";

export const RETURN_STATUSES = [
  "Mới gửi",
  "Đang xét duyệt",
  "Đã duyệt",
  "Từ chối",
  "Đang hoàn tiền",
  "Đã hoàn tiền",
  "Đã đóng",
] as const;

export type ReturnStatus = (typeof RETURN_STATUSES)[number];

export type RefundStatus = "Đang hoàn tiền" | "Hoàn tiền thành công" | "Hoàn tiền lỗi";

export type ReturnRequest = {
  id: number;
  apiReturnRequestId?: string;
  apiOrderId?: string;
  apiEvidenceIds?: string[];
  code: string;
  orderId: string;
  itemName?: string;
  customer: string;
  phone: string;
  email?: string;
  reasonCode?: string;
  reason: string;
  detail: string;
  solution: "Hoàn tiền" | "In lại (Reprint)";
  refundMethod?: string;
  date: string;
  image: string;
  evidenceName: string;
  status: ReturnStatus;
  refundStatus?: RefundStatus;
  faultParty?: FaultParty;
  refundType?: "FULL" | "PARTIAL";
  refundSource?: "RETURN_REQUEST" | "ORDER_CANCEL" | "COPYRIGHT_TAKEDOWN";
  refundAmount?: number;
  idempotencyKey?: string;
  isDL07?: boolean;
  adminReason?: string;
};
