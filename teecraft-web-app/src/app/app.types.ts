import type { Dispatch, SetStateAction } from "react";
import type { DesignItem } from "../domain/design";
import type {
  ApprovalLog,
  PartnerConfig,
  ProductionOrder,
  WebhookLog,
} from "../domain/fulfillment";
import type { CartSelectionItem, CheckoutOrderInput, StoreOrder } from "../domain/order";
import type { ReturnRequest } from "../domain/return-request";
import type { Role, View } from "./navigation";

export type CustomerAddress = {
  id: string;
  recipient: string;
  phone: string;
  street: string;
  district: string;
  city: string;
  isDefault: boolean;
};

export type CustomerSession = {
  loggedIn: boolean;
  name: string;
  email: string;
  phone: string;
  consentNd13At: string;
  addresses: CustomerAddress[];
};

export type AppContextValue = {
  role: Role;
  setRole: Dispatch<SetStateAction<Role>>;
  view: View;
  setView: Dispatch<SetStateAction<View>>;
  selected: number;
  setSelected: Dispatch<SetStateAction<number>>;
  cartItems: CartSelectionItem[];
  setCartItems: Dispatch<SetStateAction<CartSelectionItem[]>>;
  addToCart: (item: Omit<CartSelectionItem, "key" | "isAvailable">) => void;
  designItems: DesignItem[];
  setDesignItems: Dispatch<SetStateAction<DesignItem[]>>;
  approvalLogs: ApprovalLog[];
  setApprovalLogs: Dispatch<SetStateAction<ApprovalLog[]>>;
  orders: StoreOrder[];
  setOrders: Dispatch<SetStateAction<StoreOrder[]>>;
  lastOrder: StoreOrder | null;
  setLastOrder: Dispatch<SetStateAction<StoreOrder | null>>;
  partners: PartnerConfig[];
  setPartners: Dispatch<SetStateAction<PartnerConfig[]>>;
  productionOrders: ProductionOrder[];
  setProductionOrders: Dispatch<SetStateAction<ProductionOrder[]>>;
  webhookLogs: WebhookLog[];
  setWebhookLogs: Dispatch<SetStateAction<WebhookLog[]>>;
  returnRequests: ReturnRequest[];
  setReturnRequests: Dispatch<SetStateAction<ReturnRequest[]>>;
  customerSession: CustomerSession;
  setCustomerSession: Dispatch<SetStateAction<CustomerSession>>;
  demoMode: boolean;
  setDemoMode: Dispatch<SetStateAction<boolean>>;
  placeOrder: (input: CheckoutOrderInput) => void;
};
