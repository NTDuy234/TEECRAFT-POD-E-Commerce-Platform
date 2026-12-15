export type CouponEvalResult = {
  valid: boolean;
  code: string;
  discountAmount: number;
  label: string;
  error?: string;
};

export const AVAILABLE_COUPONS = [
  { code: "TEECRAFT15", badge: "TEECRAFT15 (-15%)" },
  { code: "TEECRAFT50", badge: "TEECRAFT50 (-50k từ 250k)" },
  { code: "FREESHIP", badge: "FREESHIP (0đ ship)" },
] as const;

export function evaluateCoupon(
  rawCode: string,
  subtotal: number,
  shippingFee: number,
): CouponEvalResult {
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    return { valid: false, code: "", discountAmount: 0, label: "" };
  }
  if (subtotal <= 0) {
    return {
      valid: false,
      code,
      discountAmount: 0,
      label: "",
      error: "Giỏ hàng trống, không thể áp dụng mã.",
    };
  }
  if (code === "TEECRAFT" || code === "TEECRAFT15") {
    const discountAmount = Math.min(Math.max(0, subtotal - 1000), Math.round(subtotal * 0.15));
    return {
      valid: true,
      code,
      discountAmount,
      label: `Giảm 15% (${code})`,
    };
  }
  if (code === "TEECRAFT50") {
    if (subtotal < 250000) {
      return {
        valid: false,
        code,
        discountAmount: 0,
        label: "",
        error: "Mã TEECRAFT50 áp dụng cho đơn từ 250.000 ₫.",
      };
    }
    return {
      valid: true,
      code,
      discountAmount: Math.min(Math.max(0, subtotal - 1000), 50000),
      label: "Giảm 50.000 ₫ (TEECRAFT50)",
    };
  }
  if (code === "FREESHIP") {
    return {
      valid: true,
      code,
      discountAmount: shippingFee,
      label: shippingFee > 0 ? "Miễn phí vận chuyển (FREESHIP)" : "Đơn đã đủ điều kiện Freeship",
    };
  }
  return {
    valid: false,
    code,
    discountAmount: 0,
    label: "",
    error: "Mã không hợp lệ. Thử: TEECRAFT, TEECRAFT15, TEECRAFT50 hoặc FREESHIP.",
  };
}
