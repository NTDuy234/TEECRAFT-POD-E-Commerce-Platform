import { createContext, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { initialDesignerItems } from "../data/designs.mock";
import {
  initialApprovalLogs,
  initialPartners,
  initialProductionOrders,
  initialWebhookLogs,
} from "../data/fulfillment.mock";
import { initialOrders } from "../data/orders.mock";
import { initialReturnRequests } from "../data/returns.mock";
import type { DesignItem } from "../domain/design";
import type {
  ApprovalLog,
  PartnerConfig,
  ProductionOrder,
  WebhookLog,
} from "../domain/fulfillment";
import type { CartSelectionItem, CheckoutOrderInput, StoreOrder } from "../domain/order";
import type { ReturnRequest } from "../domain/return-request";
import { createOrder } from "../services/order.service";
import type { AppContextValue, CustomerSession } from "./app.types";
import type { Role, View } from "./navigation";

const AppContext = createContext<AppContextValue | null>(null);

const initialCartItems: CartSelectionItem[] = [
  {
    key: "1-Đen Classic-L-Mặt trước",
    productId: 1,
    color: "Đen Classic",
    colorHex: "#22252A",
    size: "L",
    printSide: "Mặt trước",
    blankStyle: "Áo thun Cotton Dày Heavyweight",
    quantity: 1,
    isAvailable: true,
    isTakenDown: false,
  },
  {
    key: "4-Trắng Tinh-M-Mặt trước",
    productId: 4,
    color: "Trắng Tinh",
    colorHex: "#F8FAFC",
    size: "M",
    printSide: "Mặt trước",
    blankStyle: "Áo thun Basic Thoáng Mát",
    quantity: 1,
    isAvailable: true,
    isTakenDown: false,
  },
];

const initialCustomerSession: CustomerSession = {
  loggedIn: true,
  name: "Nguyễn Minh Anh",
  email: "minhanh@example.com",
  phone: "0903 421 886",
  consentNd13At: "01/12/2026 · 09:15",
  addresses: [
    {
      id: "addr-1",
      recipient: "Nguyễn Minh Anh",
      phone: "0903 421 886",
      street: "128 Nguyễn Trãi, Phường 3",
      district: "Quận 5",
      city: "TP. Hồ Chí Minh",
      isDefault: true,
    },
    {
      id: "addr-2",
      recipient: "Nguyễn Minh Anh (Văn phòng)",
      phone: "0903 421 886",
      street: "227 Nguyễn Văn Cừ, Phường 4",
      district: "Quận 5",
      city: "TP. Hồ Chí Minh",
      isDefault: false,
    },
  ],
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<Role>("store");
  const [view, setView] = useState<View>("home");
  const [selected, setSelected] = useState(1);
  const [cartItems, setCartItems] = useState<CartSelectionItem[]>(initialCartItems);
  const [designItems, setDesignItems] = useState<DesignItem[]>(initialDesignerItems);
  const [approvalLogs, setApprovalLogs] = useState<ApprovalLog[]>(initialApprovalLogs);
  const [orders, setOrders] = useState<StoreOrder[]>(initialOrders);
  const [lastOrder, setLastOrder] = useState<StoreOrder | null>(initialOrders[0]);
  const [partners, setPartners] = useState<PartnerConfig[]>(initialPartners);
  const [productionOrders, setProductionOrders] =
    useState<ProductionOrder[]>(initialProductionOrders);
  const [webhookLogs, setWebhookLogs] = useState<WebhookLog[]>(initialWebhookLogs);
  const [returnRequests, setReturnRequests] = useState<ReturnRequest[]>(initialReturnRequests);
  const [customerSession, setCustomerSession] = useState<CustomerSession>(initialCustomerSession);
  const [demoMode, setDemoMode] = useState(false);

  const addToCart = (item: Omit<CartSelectionItem, "key" | "isAvailable">) => {
    const key = `${item.productId}-${item.color}-${item.size}-${item.printSide}`;
    setCartItems((current) => {
      const existing = current.find((entry) => entry.key === key);
      if (existing) {
        return current.map((entry) =>
          entry.key === key
            ? { ...entry, quantity: Math.min(99, entry.quantity + item.quantity) }
            : entry,
        );
      }
      return [...current, { ...item, key, isAvailable: true }];
    });
  };

  const placeOrder = (input: CheckoutOrderInput) => {
    const order = createOrder(input);
    setOrders((current) => [order, ...current]);
    setLastOrder(order);
    if (order.paymentStatus === "Success") {
      setCartItems([]);
    }
    setView("confirmation");
  };

  const value = useMemo<AppContextValue>(
    () => ({
      role,
      setRole,
      view,
      setView,
      selected,
      setSelected,
      cartItems,
      setCartItems,
      addToCart,
      designItems,
      setDesignItems,
      approvalLogs,
      setApprovalLogs,
      orders,
      setOrders,
      lastOrder,
      setLastOrder,
      partners,
      setPartners,
      productionOrders,
      setProductionOrders,
      webhookLogs,
      setWebhookLogs,
      returnRequests,
      setReturnRequests,
      customerSession,
      setCustomerSession,
      demoMode,
      setDemoMode,
      placeOrder,
    }),
    [
      role,
      view,
      selected,
      cartItems,
      designItems,
      approvalLogs,
      orders,
      lastOrder,
      partners,
      productionOrders,
      webhookLogs,
      returnRequests,
      customerSession,
      demoMode,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used inside AppProvider");
  return value;
}
