import { photos } from "../data/products.mock";
import type { StoreOrder } from "../domain/order";
import type { ReturnRequest } from "../domain/return-request";

type CreateReturnInput = {
  order: StoreOrder;
  requests: ReturnRequest[];
  itemName?: string;
  reasonCode?: string;
  reason: string;
  detail: string;
  solution: "Hoàn tiền" | "In lại (Reprint)";
  refundMethod?: string;
  evidenceName?: string;
  now?: Date;
};

export function createReturnRequest({
  order,
  requests,
  itemName,
  reasonCode = "PRINT_DEFECT",
  reason,
  detail,
  solution,
  refundMethod = "Hoàn về ví/thẻ nguồn",
  evidenceName = "anh-minh-chung-khach-hang.jpg",
  now = new Date(),
}: CreateReturnInput): ReturnRequest {
  const date = [
    String(now.getDate()).padStart(2, "0"),
    String(now.getMonth() + 1).padStart(2, "0"),
    now.getFullYear(),
  ].join("/");

  return {
    id: Math.max(...requests.map((item) => item.id), 0) + 1,
    code: `#RT-${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(
      2,
      "0",
    )}-${String(now.getTime()).slice(-2)}`,
    orderId: order.id,
    itemName,
    customer: order.customer,
    phone: order.phone,
    email: order.email,
    reasonCode,
    reason,
    detail: detail.trim(),
    solution,
    refundMethod,
    date,
    image: photos[4],
    evidenceName,
    status: "Mới gửi",
    refundStatus: solution === "Hoàn tiền" ? "Đang hoàn tiền" : undefined,
  };
}
