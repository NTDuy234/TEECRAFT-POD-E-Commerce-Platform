import type { Dispatch, SetStateAction } from "react";
import type { PaymentGatewaySession } from "../components/commerce/PaymentGatewayModal";
import type { Product } from "../data/products.mock";
import type { DesignItem } from "../domain/design";
import type {
  ApprovalLog,
  PartnerConfig,
  ProductionOrder,
  WebhookLog,
} from "../domain/fulfillment";
import type { CartSelectionItem, CheckoutOrderInput, StoreOrder } from "../domain/order";
import type { ReturnRequest } from "../domain/return-request";
import type { ApiAuthUser } from "../services/api.client";
import type { Role, View } from "./navigation";

export type CustomerAddress = {
  id: string;
  recipient: string;
  phone: string;
  street: string;
  ward?: string;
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
  setRole: (r: Role) => void;
  authUser: ApiAuthUser | null;
  loginUser: (
    email: string,
    password: string,
  ) => Promise<{ ok: boolean; error?: string; redirectPortal?: Role }>;
  registerUser: (input: {
    email: string;
    phone?: string;
    fullName: string;
    password: string;
    consentNd13: boolean;
    roleCode?: "CUSTOMER" | "DESIGNER";
  }) => Promise<{ ok: boolean; error?: string }>;
  logoutUser: () => void;
  authPromptMessage: string;
  setAuthPromptMessage: Dispatch<SetStateAction<string>>;
  postLoginView: View | null;
  setPostLoginView: Dispatch<SetStateAction<View | null>>;
  view: View;
  setView: (v: View, options?: { replace?: boolean }) => void;
  selected: number;
  setSelected: Dispatch<SetStateAction<number>>;
  selectedArtist: string;
  openArtist: (artistName: string) => void;
  openProduct: (idOrUuid: number | string, prodObj?: Product) => void;
  catalogPreset: { category?: string; sort?: string; focusSearch?: boolean };
  setCatalogPreset: Dispatch<SetStateAction<{ category?: string; sort?: string; focusSearch?: boolean }>>;
  openProductsWithFilter: (preset?: { category?: string; sort?: string; focusSearch?: boolean }) => void;
  trackingPrefill: { orderCode?: string; email?: string } | null;
  setTrackingPrefill: Dispatch<SetStateAction<{ orderCode?: string; email?: string } | null>>;
  returnPrefillOrderId: string | null;
  setReturnPrefillOrderId: Dispatch<SetStateAction<string | null>>;
  activeInvoiceCode: string;
  openInvoice: (orderCode: string) => void;
  activePolicySlug: string;
  openPolicy: (slug: string) => void;
  catalogProducts: Product[];
  wishlistIds: string[];
  toggleWishlist: (uiProductId: number, apiProductId?: string) => Promise<void>;
  isAuthHydrating: boolean;
  updateProfileItem: (input: { fullName: string; phone?: string }) => Promise<{ ok: boolean; error?: string }>;
  changePasswordItem: (input: { currentPassword: string; newPassword: string }) => Promise<{ ok: boolean; error?: string }>;
  sendEmailVerifyOtpItem: () => Promise<{ ok: boolean; alreadyVerified?: boolean; maskedEmail?: string; error?: string }>;
  confirmEmailVerifyOtpItem: (otp: string) => Promise<{ ok: boolean; error?: string }>;
  cartItems: CartSelectionItem[];
  setCartItems: Dispatch<SetStateAction<CartSelectionItem[]>>;
  cartDrawerOpen: boolean;
  setCartDrawerOpen: Dispatch<SetStateAction<boolean>>;
  addToCart: (
    item: Omit<CartSelectionItem, "key" | "isAvailable">,
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string } | void;
  updateCartQuantity: (key: string, quantity: number) => void;
  removeCartLine: (key: string) => void;
  appliedCoupon: string;
  setAppliedCoupon: Dispatch<SetStateAction<string>>;
  addAddressItem: (addr: {
    recipient: string;
    phone: string;
    street: string;
    ward?: string;
    district: string;
    city: string;
    isDefault?: boolean;
  }) => Promise<void>;
  updateAddressItem: (
    addressId: string,
    addr: {
      recipient: string;
      phone: string;
      street: string;
      ward?: string;
      district: string;
      city: string;
      isDefault?: boolean;
    },
  ) => Promise<void>;
  deleteAddressItem: (addressId: string) => Promise<void>;
  setDefaultAddressItem: (addressId: string) => Promise<void>;
  refreshMyOrders: () => Promise<StoreOrder[] | null>;
  refreshMyReturns: () => Promise<void>;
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
  backendOnline: boolean;
  backendProductCount: number | null;
  activePaymentSession: PaymentGatewaySession | null;
  resolveActivePayment: (outcome: "Success" | "Failed" | "Timeout") => Promise<void>;
  closeActivePayment: () => void;
  openRetryPayment: (
    order: StoreOrder,
    gatewayOverride?: "VNPAY" | "MOMO" | "VIETQR" | "COD",
  ) => Promise<void>;
  placeOrder: (input: CheckoutOrderInput) => Promise<void>;
  ensureProductionOrder: (order: StoreOrder) => void;
  revokeOrderFromCustomer: (
    orderId: string,
    reason: string,
  ) => Promise<{ ok: boolean; pending?: boolean; message?: string }>;
};
