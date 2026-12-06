export type PaymentStatus = "Pending" | "Success" | "Failed" | "Timeout" | "Refunded";

export type PaymentGatewayMethod = "VNPay" | "MoMo" | "VietQR";

export type StoreOrderLine = {
  productId: number;
  name: string;
  image: string;
  color: string;
  size: string;
  printSide?: "Mặt trước" | "Mặt sau";
  blankStyle?: string;
  quantity: number;
  unitPrice: number;
  isAvailable?: boolean;
  isTakenDown?: boolean;
};

export type CartSelectionItem = {
  key: string;
  productId: number;
  color: string;
  colorHex: string;
  size: string;
  printSide: "Mặt trước" | "Mặt sau";
  blankStyle: string;
  quantity: number;
  isAvailable: boolean;
  isTakenDown?: boolean;
};

export type StoreOrder = {
  id: string;
  customer: string;
  phone: string;
  email: string;
  address: string;
  contact: string;
  product: string;
  quantity: number;
  value: string;
  total: number;
  payment: string;
  paymentStatus?: PaymentStatus;
  paymentMethod: string;
  shippingMethod: string;
  status: string;
  date: string;
  trackingCode?: string;
  carrierName?: string;
  deliveredAt?: string;
  policyAcceptedAt?: string;
  canRevoke?: boolean;
  revokeBlockedReason?: string;
  lines: StoreOrderLine[];
};

export type CheckoutOrderInput = Omit<
  StoreOrder,
  "id" | "contact" | "product" | "quantity" | "value" | "status" | "date"
> & {
  initialPaymentOutcome?: "Success" | "Failed" | "Timeout";
};
