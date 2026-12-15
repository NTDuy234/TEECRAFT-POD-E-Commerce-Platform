import type { CheckoutOrderInput, StoreOrder } from "../domain/order";
import { formatPrice } from "../data/products.mock";

export function createOrder(input: CheckoutOrderInput, now = new Date()): StoreOrder {
  const date = [
    String(now.getDate()).padStart(2, "0"),
    String(now.getMonth() + 1).padStart(2, "0"),
    now.getFullYear(),
  ].join("/");
  const time = now.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  const orderCode = `#TC-2026-${String(now.getTime()).slice(-4)}`;
  const firstLine = input.lines[0];
  const quantity = input.lines.reduce((sum, line) => sum + line.quantity, 0);
  const outcome = input.initialPaymentOutcome || "Success";

  return {
    ...input,
    id: orderCode,
    contact: `${input.phone} · ${input.address.split(",").at(-1)?.trim()}`,
    product: `${firstLine.name} / ${firstLine.color} / ${firstLine.size}${
      input.lines.length > 1 ? ` +${input.lines.length - 1} sản phẩm` : ""
    }`,
    quantity,
    value: formatPrice(input.total),
    payment:
      outcome === "Success"
        ? "Thành công"
        : outcome === "Failed"
          ? "Thất bại"
          : outcome === "Pending"
            ? "Chờ thanh toán"
            : "Chờ đối soát",
    paymentStatus: outcome,
    status: outcome === "Success" ? "Đã duyệt" : "Chờ thanh toán",
    canRevoke: true,
    date: `${date} · ${time}`,
  };
}
