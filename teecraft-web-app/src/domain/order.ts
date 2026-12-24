import type { FabricLineId, FitGender, GarmentSilhouette } from "../components/commerce/shirtTypes";

export type PaymentStatus = "Pending" | "Success" | "Failed" | "Timeout" | "Refunded";

export type PaymentGatewayMethod = "VNPay" | "MoMo" | "VietQR" | "COD";

export type StoreOrderLine = {
  productId: number;
  name: string;
  image: string;
  color: string;
  size: string;
  printSide?: "Mặt trước" | "Mặt sau";
  blankStyle?: string;
  garmentKey?: GarmentSilhouette;
  fabricKey?: FabricLineId;
  genderFit?: FitGender;
  quantity: number;
  unitPrice: number;
  isAvailable?: boolean;
  isTakenDown?: boolean;
};

export type CartSelectionItem = {
  key: string;
  apiCartItemId?: string;
  apiProductId?: string;
  productId: number;
  productName?: string;
  productImage?: string;
  color: string;
  colorHex: string;
  size: string;
  printSide: "Mặt trước" | "Mặt sau";
  blankStyle: string;
  garmentKey?: GarmentSilhouette;
  fabricKey?: FabricLineId;
  genderFit?: FitGender;
  unitPrice?: number;
  quantity: number;
  isAvailable: boolean;
  isTakenDown?: boolean;
};

export type StoreOrder = {
  id: string;
  apiOrderId?: string;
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
  revokeStatus?: "PENDING" | "ACCEPT" | "REJECT" | null;
  revokeBlockedReason?: string;
  lines: StoreOrderLine[];
};

export type CheckoutOrderInput = Omit<
  StoreOrder,
  "id" | "contact" | "product" | "quantity" | "value" | "status" | "date"
> & {
  initialPaymentOutcome?: "Pending" | "Success" | "Failed" | "Timeout";
  couponCode?: string;
  selectedAddressId?: string;
};
