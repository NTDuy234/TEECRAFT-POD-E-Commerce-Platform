import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { PaymentGatewaySession } from "../components/commerce/PaymentGatewayModal";
import {
  computeGarmentUnitPrice,
  type FabricLineId,
  type FitGender,
  type GarmentSilhouette,
} from "../components/commerce/shirtTypes";
import { initialDesignerItems } from "../data/designs.mock";
import {
  initialApprovalLogs,
  initialPartners,
  initialProductionOrders,
  initialWebhookLogs,
} from "../data/fulfillment.mock";
import { COLOR_SWATCHES, formatPrice, photos, type Product } from "../data/products.mock";
import { initialReturnRequests } from "../data/returns.mock";
import type { DesignItem } from "../domain/design";
import type {
  ApprovalLog,
  PartnerConfig,
  ProductionOrder,
  WebhookLog,
} from "../domain/fulfillment";
import type { CartSelectionItem, CheckoutOrderInput, StoreOrder } from "../domain/order";
import type { ReturnRequest, ReturnStatus } from "../domain/return-request";
import {
  type ApiAddress,
  type ApiAuthUser,
  type ApiCartItem,
  ApiClientError,
  type ApiOrderRecord,
  type ApiReturnRecord,
  addAddressApi,
  addCartItemApi,
  canRoleAccessPortal,
  changePasswordApi,
  checkApiHealth,
  clearStoredAuth,
  createCheckoutOrderApi,
  deleteAddressApi,
  fetchAddressesApi,
  fetchCartApi,
  fetchMeApi,
  fetchMyOrdersApi,
  fetchMyReturnsApi,
  fetchShopCatalogStats,
  fetchShopProductDetailApi,
  fetchShopProductsApi,
  fetchWishlistApi,
  getStoredAuth,
  loginApi,
  registerApi,
  removeCartItemApi,
  resolveVariantForUiProduct,
  retryPaymentApi,
  revokeOrderViaApi,
  roleToPortal,
  saveStoredAuth,
  sendVerifyEmailOtpApi,
  setDefaultAddressApi,
  toggleWishlistApi,
  triggerPaymentOutcomeApi,
  updateAddressApi,
  updateCartItemApi,
  updateProfileApi,
  verifyEmailOtpApi,
} from "../services/api.client";
import {
  hashUuidToNumericId,
  mapApiProductToUiProduct,
  resolveApiMediaUrl,
} from "../services/catalog.adapter";
import { deriveStoreCatalog } from "../services/catalog.service";
import {
  createProductionOrderFromStoreOrder,
  formatNowTimestamp,
} from "../services/fulfillment.service";
import { createOrder } from "../services/order.service";
import type { AppContextValue, CustomerAddress, CustomerSession } from "./app.types";
import type { Role, View } from "./navigation";

const AppContext = createContext<AppContextValue | null>(null);
const GUEST_CART_KEY = "teecraft_guest_cart";
const GUEST_WISHLIST_KEY = "teecraft_wishlist_ids";

const STATIC_VIEW_PATHS: Partial<Record<View, string>> = {
  home: "/",
  products: "/products",
  cart: "/cart",
  checkout: "/checkout",
  confirmation: "/confirmation",
  "my-orders": "/my-orders",
  tracking: "/tracking",
  returns: "/returns",
  account: "/account",
};

const GUEST_SESSION: CustomerSession = {
  loggedIn: false,
  name: "",
  email: "",
  phone: "",
  consentNd13At: "",
  addresses: [],
};

function loadGuestCart(): CartSelectionItem[] {
  try {
    const raw = window.localStorage.getItem(GUEST_CART_KEY);
    return raw ? (JSON.parse(raw) as CartSelectionItem[]) : [];
  } catch {
    return [];
  }
}

function saveGuestCart(items: CartSelectionItem[]) {
  try {
    window.localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

function loadGuestWishlist(): string[] {
  try {
    const raw = window.localStorage.getItem(GUEST_WISHLIST_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function saveGuestWishlist(ids: string[]) {
  try {
    window.localStorage.setItem(GUEST_WISHLIST_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

function mapDbAddresses(rows: ApiAddress[]): CustomerAddress[] {
  return rows.map((r) => ({
    id: r.address_id,
    recipient: r.recipient_name,
    phone: r.phone,
    street: r.street_address,
    ward: r.ward || "",
    district: r.district,
    city: r.province,
    isDefault: r.is_default,
  }));
}

function mapDbOrderStatus(status: string): string {
  switch (status) {
    case "Created":
    case "PendingPayment":
      return "Chờ thanh toán";
    case "PendingApproval":
    case "Approved":
      return "Đã duyệt";
    case "InProduction":
      return "Đang in";
    case "Packed":
      return "Đã đóng gói";
    case "Shipping":
      return "Đang giao";
    case "Completed":
      return "Hoàn tất";
    case "Canceled":
      return "Đã hủy";
    case "Refunded":
      return "Đã hoàn tiền";
    default:
      return status;
  }
}

function mapDbPaymentText(paymentStatus?: string | null, gateway?: string | null): string {
  switch (paymentStatus) {
    case "Success":
      return "Thành công";
    case "Failed":
      return "Thất bại";
    case "Timeout":
      return "Chờ đối soát";
    case "Refunded":
      return "Đã hoàn tiền";
    default:
      return gateway === "COD" ? "Thu hộ khi nhận (COD)" : "Chờ thanh toán";
  }
}

function mapDbGatewayLabel(gateway?: string | null): string {
  if (gateway === "MOMO") return "MoMo";
  if (gateway === "VIETQR") return "VietQR";
  if (gateway === "COD") return "COD";
  return "VNPay";
}

function findMatchingProduct(title: string, catalog: Product[]): Product | undefined {
  const lower = title.trim().toLowerCase();
  return catalog.find(
    (p) => lower.includes(p.name.toLowerCase()) || p.name.toLowerCase().includes(lower),
  );
}

function findMatchingPhoto(title: string, _fallbackIdx: number, catalog: Product[]): string {
  return findMatchingProduct(title, catalog)?.image || "";
}

function mapDbOrders(
  rows: ApiOrderRecord[],
  userEmail: string,
  catalog: Product[],
): StoreOrder[] {
  return rows.map((r, idx) => {
    const snap = r.shipping_address_snapshot || {};
    const total = Number(r.total_amount);
    const qty = r.items.reduce((s, it) => s + Number(it.quantity), 0) || 1;
    const payStatus = (r.payment_status as StoreOrder["paymentStatus"]) || "Pending";
    const lines = r.items.map((it, li) => {
      const matched = findMatchingProduct(it.title, catalog);
      return {
        productId: matched?.id ?? 1 + ((idx + li) % 24),
        name: it.title,
        image:
          (it.imageUrl ? resolveApiMediaUrl(it.imageUrl) : "") ||
          findMatchingPhoto(it.title, idx + li, catalog),
        color: it.color,
        size: it.size,
        printSide: (it.printSide === "Mặt sau" ? "Mặt sau" : "Mặt trước") as "Mặt trước" | "Mặt sau",
        blankStyle: it.blankStyle,
        garmentKey: it.garmentKey as GarmentSilhouette | undefined,
        fabricKey: it.fabricKey as FabricLineId | undefined,
        genderFit: it.genderFit as FitGender | undefined,
        quantity: Number(it.quantity),
        unitPrice: Number(it.unitPrice),
        isAvailable: true,
        isTakenDown: false,
      };
    });
    const first = lines[0];
    const recipient = typeof snap.recipient === "string" ? snap.recipient : "Khách hàng";
    const phone = typeof snap.phone === "string" ? snap.phone : "";
    const addr =
      typeof snap.address === "string"
        ? snap.address
        : [snap.street, snap.ward, snap.district, snap.province].filter(Boolean).join(", ");
    return {
      id: r.order_code,
      apiOrderId: r.order_id,
      customer: recipient,
      phone,
      email: userEmail,
      address: addr,
      contact: `${phone} - ${addr}`,
      product: first ? `${first.name} / ${first.color} / ${first.size}` : r.order_code,
      quantity: qty,
      value: formatPrice(total),
      total,
      payment: mapDbPaymentText(r.payment_status, r.gateway),
      paymentStatus: payStatus,
      paymentMethod: mapDbGatewayLabel(r.gateway),
      shippingMethod: Number(r.shipping_fee) >= 45000 ? "Giao hàng nhanh" : "Giao hàng tiêu chuẩn",
      status: mapDbOrderStatus(r.status),
      date: new Date(r.created_at).toLocaleString("vi-VN"),
      trackingCode: r.tracking_number || undefined,
      carrierName: r.carrier_code || undefined,
      deliveredAt: r.delivered_at ? new Date(r.delivered_at).toLocaleString("vi-VN") : undefined,
      policyAcceptedAt: r.policy_accepted_at
        ? new Date(r.policy_accepted_at).toLocaleString("vi-VN")
        : undefined,
      revokeStatus: r.revoke_status,
      canRevoke:
        !["InProduction", "Packed", "Shipping", "Completed", "Canceled", "Refunded"].includes(
          r.status,
        ) && !["InProduction", "Packed", "Revoked"].includes(r.production_status || ""),
      lines,
    };
  });
}

function mapDbCartItems(dbItems: ApiCartItem[], catalog: Product[]): CartSelectionItem[] {
  return dbItems.map((ci) => {
    const matched =
      catalog.find((p) => p.apiProductId === ci.product_id) ||
      catalog.find((p) => p.name.trim().toLowerCase() === ci.title.trim().toLowerCase());
    const swatch = COLOR_SWATCHES.find((c) => c.name === ci.color) || COLOR_SWATCHES[0];
    const printSide: "Mặt trước" | "Mặt sau" = ci.print_side === "Mặt sau" ? "Mặt sau" : "Mặt trước";
    const gKey = (ci.garment_key as GarmentSilhouette) || "crew-tee";
    const fKey = (ci.fabric_key as FabricLineId) || "compact-250";
    const fit = (ci.gender_fit as FitGender) || "Unisex";
    const resolvedId = matched?.id ?? hashUuidToNumericId(ci.product_id);
    const hasHttpMockup = Boolean(ci.mockup_image_key && /^https?:\/\//i.test(ci.mockup_image_key));
    const resolvedImage =
      matched?.image ||
      (hasHttpMockup ? ci.mockup_image_key! : resolveApiMediaUrl(ci.public_image_url)) ||
      "";
    return {
      key: `${resolvedId}-${gKey}-${fKey}-${fit}-${ci.color}-${ci.size}-${printSide}-${ci.cart_item_id.slice(0, 6)}`,
      apiCartItemId: ci.cart_item_id,
      apiProductId: ci.product_id,
      productId: resolvedId,
      productName: ci.title,
      productImage: resolvedImage,
      color: ci.color,
      colorHex: swatch.hex,
      size: ci.size,
      printSide,
      blankStyle: ci.blank_style || ci.title,
      garmentKey: gKey,
      fabricKey: fKey,
      genderFit: fit,
      unitPrice: Number(ci.unit_price),
      quantity: ci.quantity,
      isAvailable: ci.product_status === "Published" && ci.is_available && ci.stock > 0,
      isTakenDown: ci.product_status !== "Published",
    };
  });
}

function mapDbReturnStatus(status: string): ReturnStatus {
  switch (status) {
    case "Submitted":
      return "Mới gửi";
    case "UnderReview":
      return "Đang xét duyệt";
    case "Approved":
      return "Đã duyệt";
    case "Rejected":
      return "Từ chối";
    case "Refunding":
      return "Đang hoàn tiền";
    case "Refunded":
      return "Đã hoàn tiền";
    case "Closed":
      return "Đã đóng";
    default:
      return "Đang xét duyệt";
  }
}

function mapDbReturnReasonLabel(reasonCode: string): string {
  switch (reasonCode) {
    case "PRINT_DEFECT":
      return "Lỗi in ấn / lệch khung hình / lem mực";
    case "WRONG_ITEM_SIZE_COLOR":
      return "Giao sai size hoặc màu so với đơn đặt";
    case "FABRIC_DAMAGE":
      return "Áo bị rách, bẩn hoặc hư hỏng khi vận chuyển";
    case "WRONG_SIZE_BY_CUSTOMER":
      return "Đổi ý hoặc chọn nhầm size khi đặt";
    case "COPYRIGHT_TAKEDOWN":
      return "Sự cố bản quyền hậu kiểm (Miễn hạn 7 ngày)";
    default:
      return reasonCode;
  }
}

function mapDbReturns(rows: ApiReturnRecord[]): ReturnRequest[] {
  return rows.map((r, idx) => ({
    id: idx + 1,
    code: `#RT-${r.return_request_id.slice(0, 8).toUpperCase()}`,
    orderId: r.order_code,
    itemName: r.item_summary || r.order_code,
    customer: r.customer_email,
    phone: "",
    email: r.customer_email,
    reasonCode: r.reason_code,
    reason: mapDbReturnReasonLabel(r.reason_code),
    detail: r.reason_detail,
    solution: r.resolution_type === "REPRINT" ? "In lại (Reprint)" : "Hoàn tiền",
    date: new Date(r.created_at).toLocaleDateString("vi-VN"),
    image: photos[idx % photos.length],
    evidenceName:
      r.evidences.length > 0
        ? `${r.evidences.length} tệp (${r.evidences[0].file_key.split("/").pop() || "evidence"})`
        : "Không có tệp",
    status: mapDbReturnStatus(r.status),
    faultParty: (r.fault_party as ReturnRequest["faultParty"]) || undefined,
    refundAmount: Number(r.total_amount),
    adminReason: r.reject_reason || undefined,
  }));
}

export function AppProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();

  const [role, setRoleState] = useState<Role>("store");
  const [authUser, setAuthUser] = useState<ApiAuthUser | null>(null);
  const [isAuthHydrating, setIsAuthHydrating] = useState(true);
  const [authPromptMessage, setAuthPromptMessage] = useState("");
  const [postLoginView, setPostLoginView] = useState<View | null>(null);
  const [view, setViewState] = useState<View>("home");
  const [selected, setSelected] = useState(1);
  const [selectedArtist, setSelectedArtist] = useState("");
  const [catalogPreset, setCatalogPreset] = useState<{
    category?: string;
    sort?: string;
    search?: string;
    price?: string;
    minRating?: string;
    colorTone?: string;
    bestseller?: boolean;
    focusSearch?: boolean;
  }>({});
  const [trackingPrefill, setTrackingPrefill] = useState<{
    orderCode?: string;
    email?: string;
  } | null>(null);
  const [returnPrefillOrderId, setReturnPrefillOrderId] = useState<string | null>(null);
  const [activeInvoiceCode, setActiveInvoiceCode] = useState("");
  const [activePolicySlug, setActivePolicySlug] = useState("privacy");

  const [designItems, setDesignItems] = useState<DesignItem[]>([]);
  const [liveFeaturedProducts, setLiveFeaturedProducts] = useState<Product[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [extraProducts, setExtraProducts] = useState<Product[]>([]);
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => loadGuestWishlist());
  const [approvalLogs, setApprovalLogs] = useState<ApprovalLog[]>([]);
  const [orders, setOrders] = useState<StoreOrder[]>([]);
  const [lastOrder, setLastOrder] = useState<StoreOrder | null>(null);
  const [partners, setPartners] = useState<PartnerConfig[]>([]);
  const [productionOrders, setProductionOrders] = useState<ProductionOrder[]>([]);
  const [webhookLogs, setWebhookLogs] = useState<WebhookLog[]>([]);
  const [returnRequests, setReturnRequests] = useState<ReturnRequest[]>([]);
  const [customerSession, setCustomerSession] = useState<CustomerSession>(GUEST_SESSION);
  const [cartItems, setCartItems] = useState<CartSelectionItem[]>(() => {
    const cached = loadGuestCart();
    if (cached.length > 0) return cached;
    try {
      const authRaw = window.localStorage.getItem("teecraft_auth");
      const userId = authRaw ? (JSON.parse(authRaw)?.user?.userId as string | undefined) : undefined;
      if (userId) {
        const userCart = window.localStorage.getItem(`teecraft_cart_${userId}`);
        return userCart ? (JSON.parse(userCart) as CartSelectionItem[]) : [];
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState("");
  const [demoMode, setDemoMode] = useState(false);
  const [backendOnline, setBackendOnline] = useState(false);
  const [backendProductCount, setBackendProductCount] = useState<number | null>(null);
  const [activePaymentSession, setActivePaymentSession] = useState<PaymentGatewaySession | null>(null);

  const catalogProducts = useMemo(() => {
    const takenDownNames = new Set(
      designItems.filter((d) => d.status === "Đã gỡ (SHTT)").map((d) => d.name.trim().toLowerCase()),
    );
    const sourceList =
      liveFeaturedProducts.length > 0
        ? [...liveFeaturedProducts, ...extraProducts]
        : extraProducts;

    const merged: Product[] = [];
    const seenKeys = new Set<string>();
    const seenNames = new Set<string>();

    for (const candidate of sourceList) {
      const lowerName = candidate.name.trim().toLowerCase();
      if (takenDownNames.has(lowerName)) continue;
      const key = candidate.apiProductId || `id:${candidate.id}`;
      if (seenKeys.has(key) || seenNames.has(lowerName)) continue;
      seenKeys.add(key);
      seenNames.add(lowerName);
      merged.push(candidate);
    }
    return merged;
  }, [designItems, liveFeaturedProducts, extraProducts]);

  const registerCatalogProduct = useCallback((prod: Product) => {
    setExtraProducts((prev) => {
      if (
        prev.some(
          (p) =>
            (prod.apiProductId && p.apiProductId === prod.apiProductId) ||
            p.id === prod.id,
        )
      ) {
        return prev;
      }
      return [prod, ...prev.slice(0, 40)];
    });
  }, []);

  const buildPathForView = useCallback(
    (v: View, opts?: { prodParam?: string; invoiceCode?: string; policySlug?: string }): string => {
      if (v === "detail") {
        const current = catalogProducts.find((p) => p.id === selected);
        const param = opts?.prodParam || current?.apiProductId || String(selected);
        return `/products/${encodeURIComponent(param)}`;
      }
      if (v === "invoice") {
        const code = (opts?.invoiceCode ?? activeInvoiceCode).replace(/^#/, "");
        return `/invoice/${encodeURIComponent(code || "latest")}`;
      }
      if (v === "policy") {
        const slug = opts?.policySlug ?? activePolicySlug;
        return `/policy/${encodeURIComponent(slug || "privacy")}`;
      }
      if (v === "artist") {
        return `/artists/${encodeURIComponent(selectedArtist || "all")}`;
      }
      return STATIC_VIEW_PATHS[v] || "/";
    },
    [catalogProducts, selected, selectedArtist, activeInvoiceCode, activePolicySlug],
  );

  const setView = useCallback(
    (nextView: View, options?: { replace?: boolean }) => {
      setViewState(nextView);
      const nextPath = buildPathForView(nextView);
      if (window.location.pathname !== nextPath) {
        navigate(nextPath, { replace: options?.replace });
      }
      window.scrollTo(0, 0);
    },
    [buildPathForView, navigate],
  );

  const openProduct = useCallback(
    (idOrUuid: number | string, prodObj?: Product) => {
      if (prodObj) {
        registerCatalogProduct(prodObj);
        setSelected(prodObj.id);
        setViewState("detail");
        const param = prodObj.apiProductId || String(prodObj.id);
        navigate(`/products/${encodeURIComponent(param)}`);
        window.scrollTo(0, 0);
        return;
      }

      const targetStr = String(idOrUuid);
      const found = catalogProducts.find(
        (p) => p.apiProductId === targetStr || String(p.id) === targetStr,
      );
      if (found) {
        setSelected(found.id);
        setViewState("detail");
        const param = found.apiProductId || String(found.id);
        navigate(`/products/${encodeURIComponent(param)}`);
        window.scrollTo(0, 0);
        return;
      }

      if (typeof idOrUuid === "number") {
        setSelected(idOrUuid);
      }
      setViewState("detail");
      navigate(`/products/${encodeURIComponent(targetStr)}`);
      window.scrollTo(0, 0);
    },
    [catalogProducts, navigate, registerCatalogProduct],
  );

  const openProductsWithFilter = useCallback(
    (preset?: {
      category?: string;
      sort?: string;
      search?: string;
      price?: string;
      minRating?: string;
      colorTone?: string;
      bestseller?: boolean;
      focusSearch?: boolean;
    }) => {
      setCatalogPreset(preset || {});
      setViewState("products");
      if (location.pathname !== "/products") {
        navigate("/products");
      }
      window.scrollTo(0, 0);
    },
    [location.pathname, navigate],
  );

  const openInvoice = useCallback(
    (orderCode: string) => {
      setActiveInvoiceCode(orderCode);
      setViewState("invoice");
      navigate(`/invoice/${encodeURIComponent(orderCode.replace(/^#/, ""))}`);
      window.scrollTo(0, 0);
    },
    [navigate],
  );

  const openArtist = useCallback(
    (artistName: string) => {
      const clean = artistName.trim();
      if (!clean) return;
      setSelectedArtist(clean);
      setViewState("artist");
      navigate(`/artists/${encodeURIComponent(clean)}`);
      window.scrollTo(0, 0);
    },
    [navigate],
  );

  const openPolicy = useCallback(
    (slug: string) => {
      const normalized = ["privacy", "terms", "shipping", "sizing"].includes(slug)
        ? slug
        : "privacy";
      setActivePolicySlug(normalized);
      setViewState("policy");
      navigate(`/policy/${normalized}`);
      window.scrollTo(0, 0);
    },
    [navigate],
  );

  const hydrateAuthenticatedUser = async (
    user: ApiAuthUser,
    catalog: Product[],
    autoSwitchPortal: boolean,
  ) => {
    setAuthUser(user);
    if (autoSwitchPortal) {
      const portal = roleToPortal(user.role);
      setRoleState(portal);
      if (portal !== "store") {
        navigate(`/${portal}`);
      }
    }

    try {
      const [addrs, dbOrders, dbCart, dbWishlist, dbReturns] = await Promise.all([
        fetchAddressesApi().catch(() => [] as ApiAddress[]),
        fetchMyOrdersApi().catch(() => [] as ApiOrderRecord[]),
        fetchCartApi().catch(() => ({ cartId: "", items: [] as ApiCartItem[] })),
        fetchWishlistApi().catch(() => ({ productIds: [] as string[], items: [] })),
        user.role === "CUSTOMER"
          ? fetchMyReturnsApi().catch(() => null as ApiReturnRecord[] | null)
          : Promise.resolve(null),
      ]);

      // Sync guest wishlist UUIDs into DB when logging in
      const guestWishlist = loadGuestWishlist();
      let resolvedWishlist = dbWishlist.productIds || [];
      if (guestWishlist.length > 0) {
        for (const gid of guestWishlist) {
          if (gid.includes("-") && !resolvedWishlist.includes(gid)) {
            const res = await toggleWishlistApi(gid).catch(() => null);
            if (res?.productIds) resolvedWishlist = res.productIds;
          }
        }
        saveGuestWishlist([]);
      }
      setWishlistIds(resolvedWishlist);

      // Push guest cart items into Postgres cart
      const guestCart = loadGuestCart();
      let finalCartItems = dbCart.items;
      if (guestCart.length > 0) {
        for (const gi of guestCart) {
          const matchedProd = catalog.find((p) => p.id === gi.productId);
          const resolved = await resolveVariantForUiProduct(
            matchedProd?.name || "Beagle Samurai In Japan",
            gi.color,
            gi.size,
            matchedProd?.apiProductId,
          );
          if (resolved.ok) {
            const updated = await addCartItemApi(resolved.variantId, gi.quantity, {
              garmentKey: gi.garmentKey,
              fabricKey: gi.fabricKey,
              genderFit: gi.genderFit,
              printSide: gi.printSide,
              blankStyle: gi.blankStyle,
            }).catch(() => null);
            if (updated) finalCartItems = updated.items;
          }
        }
        saveGuestCart([]);
      }

      setCustomerSession({
        loggedIn: true,
        name: user.fullName,
        email: user.email,
        phone: user.phone || addrs[0]?.phone || "",
        consentNd13At: "Đã xác thực NĐ 13/2023",
        addresses: mapDbAddresses(addrs),
      });
      setOrders(mapDbOrders(dbOrders, user.email, catalog));
      if (finalCartItems.length > 0) {
        const mapped = mapDbCartItems(finalCartItems, catalog);
        setCartItems(mapped);
        try {
          window.localStorage.setItem(`teecraft_cart_${user.userId}`, JSON.stringify(mapped));
        } catch {
          // ignore
        }
      } else {
        setCartItems([]);
        try {
          window.localStorage.setItem(`teecraft_cart_${user.userId}`, "[]");
        } catch {
          // ignore
        }
      }
      if (dbReturns !== null) {
        setReturnRequests(mapDbReturns(dbReturns));
      }
    } catch {
      setCustomerSession({
        loggedIn: true,
        name: user.fullName,
        email: user.email,
        phone: user.phone || "",
        consentNd13At: "Đã xác thực NĐ 13/2023",
        addresses: [],
      });
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const health = await checkApiHealth();
        if (!active) return;
        const isUp = Boolean(health?.ok && health?.db === "up");
        setBackendOnline(isUp);

        if (isUp) {
          const [stats, featuredRes] = await Promise.all([
            fetchShopCatalogStats(),
            fetchShopProductsApi({ page: 1, pageSize: 24, sort: "popular" }).catch(() => null),
          ]);
          if (active && stats) setBackendProductCount(stats.total);
          let seededCatalog = catalogProducts;
          if (active && featuredRes?.items) {
            const mappedFeatured = featuredRes.items.map((item, idx) =>
              mapApiProductToUiProduct(item, idx),
            );
            setLiveFeaturedProducts(mappedFeatured);
            seededCatalog = mappedFeatured;
          }
          const stored = getStoredAuth();
          if (stored) {
            const verified = await fetchMeApi();
            if (active && verified) {
              const mergedUser = { ...stored.user, ...verified };
              saveStoredAuth(stored.token, mergedUser);
              await hydrateAuthenticatedUser(mergedUser, seededCatalog, false);
            }
          }
        } else if (active) {
          setAuthUser(null);
          setCustomerSession(GUEST_SESSION);
        }
      } finally {
        if (active) {
          setCatalogLoaded(true);
          setIsAuthHydrating(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Keep authenticated user cart cached in localStorage so hard reloads never flash 0 items
  useEffect(() => {
    if (authUser?.userId) {
      try {
        window.localStorage.setItem(`teecraft_cart_${authUser.userId}`, JSON.stringify(cartItems));
      } catch {
        // ignore
      }
    }
  }, [authUser?.userId, cartItems]);

  // Sync auth state across tabs if teecraft_auth changes externally
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== "teecraft_auth") return;
      const stored = getStoredAuth();
      if (!stored) {
        setAuthUser(null);
        setCustomerSession(GUEST_SESSION);
        setRoleState("store");
      } else if (stored.user.userId !== authUser?.userId || stored.user.role !== authUser?.role) {
        void hydrateAuthenticatedUser(stored.user, catalogProducts, false);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [authUser?.userId, authUser?.role, catalogProducts]);

  // Synchronize URL pathname & browser Back/Forward with view/role/product
  useEffect(() => {
    const rawPath = location.pathname.replace(/\/+$/, "") || "/";

    if (rawPath === "/login") {
      setRoleState("store");
      setViewState("account");
      navigate("/account", { replace: true });
      return;
    }

    if (rawPath === "/designer" || rawPath === "/factory" || rawPath === "/admin") {
      const targetRole = rawPath.slice(1) as "designer" | "factory" | "admin";
      if (isAuthHydrating) return;
      if (canRoleAccessPortal(targetRole, authUser?.role)) {
        setRoleState(targetRole);
      } else {
        setRoleState("store");
        const roleMessages: Record<"designer" | "factory" | "admin", string> = {
          designer: "Vui lòng đăng nhập tài khoản Nhà thiết kế để truy cập Kênh Thiết kế.",
          factory: "Vui lòng đăng nhập tài khoản Xưởng in để truy cập Kênh Xưởng in.",
          admin: "Vui lòng đăng nhập tài khoản Quản trị viên để truy cập Trang Quản trị.",
        };
        setAuthPromptMessage(roleMessages[targetRole]);
        setViewState("account");
        navigate("/account", { replace: true });
      }
      return;
    }

    setRoleState("store");

    if (rawPath.startsWith("/products/")) {
      const param = decodeURIComponent(rawPath.slice("/products/".length));
      setViewState("detail");
      const matched = catalogProducts.find(
        (p) => p.apiProductId === param || String(p.id) === param,
      );
      if (matched) {
        setSelected(matched.id);
      } else if (backendOnline && param.includes("-")) {
        fetchShopProductDetailApi(param)
          .then((detail) => {
            const mapped = mapApiProductToUiProduct(detail);
            mapped.description = detail.description;
            mapped.license = detail.license;
            registerCatalogProduct(mapped);
            setSelected(mapped.id);
          })
          .catch(() => {});
      }
      return;
    }

    if (rawPath.startsWith("/invoice/")) {
      const code = decodeURIComponent(rawPath.slice("/invoice/".length));
      setActiveInvoiceCode(code);
      setViewState("invoice");
      return;
    }

    if (rawPath.startsWith("/policy/")) {
      const slug = decodeURIComponent(rawPath.slice("/policy/".length));
      setActivePolicySlug(
        ["privacy", "terms", "shipping", "sizing"].includes(slug) ? slug : "privacy",
      );
      setViewState("policy");
      return;
    }

    if (rawPath.startsWith("/artists/")) {
      const artistName = decodeURIComponent(rawPath.slice("/artists/".length));
      setSelectedArtist(artistName);
      setViewState("artist");
      return;
    }

    if (rawPath === "/tracking" || rawPath === "/track") {
      const qs = new URLSearchParams(location.search);
      const qOrder = qs.get("order");
      const qEmail = qs.get("email");
      if (qOrder) {
        setTrackingPrefill({ orderCode: qOrder, email: qEmail || undefined });
      }
      setViewState("tracking");
      return;
    }

    const matchedEntry = Object.entries(STATIC_VIEW_PATHS).find(([, path]) => path === rawPath);
    if (matchedEntry) {
      setViewState(matchedEntry[0] as View);
    } else {
      setViewState("home");
    }
  }, [
    location.pathname,
    location.search,
    isAuthHydrating,
    authUser?.role,
    backendOnline,
    catalogProducts,
    navigate,
    registerCatalogProduct,
  ]);

  /** Strict RBAC setter: shoppers & guests CANNOT switch to Admin/Designer/Factory portals. */
  const setRole = (nextRole: Role) => {
    if (!canRoleAccessPortal(nextRole, authUser?.role)) {
      return;
    }
    setRoleState(nextRole);
    if (nextRole === "store") {
      navigate(buildPathForView(view));
    } else {
      navigate(`/${nextRole}`);
    }
  };

  const loginUser = async (email: string, password: string) => {
    try {
      const { user } = await loginApi(email, password);
      setAuthPromptMessage("");
      await hydrateAuthenticatedUser(user, catalogProducts, true);
      const targetPortal = roleToPortal(user.role);
      if (targetPortal === "store") {
        if (postLoginView) {
          const dest = postLoginView;
          setPostLoginView(null);
          setView(dest);
        } else {
          setView("home");
        }
      }
      return { ok: true, redirectPortal: targetPortal };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof ApiClientError ? err.message : "Không thể kết nối máy chủ đăng nhập.",
      };
    }
  };

  const registerUser = async (input: {
    email: string;
    phone?: string;
    fullName: string;
    password: string;
    consentNd13: boolean;
    roleCode?: "CUSTOMER" | "DESIGNER";
  }) => {
    try {
      const { user } = await registerApi(input);
      setAuthPromptMessage("");
      await hydrateAuthenticatedUser(user, catalogProducts, true);
      if (roleToPortal(user.role) === "store") {
        if (postLoginView) {
          const dest = postLoginView;
          setPostLoginView(null);
          setView(dest);
        } else {
          setView("home");
        }
      }
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof ApiClientError ? err.message : "Đăng ký thất bại.",
      };
    }
  };

  const logoutUser = () => {
    clearStoredAuth();
    saveGuestCart([]);
    setAuthUser(null);
    setRoleState("store");
    setDemoMode(false);
    setCustomerSession(GUEST_SESSION);
    setOrders([]);
    setLastOrder(null);
    setCartItems([]);
    setWishlistIds([]);
    saveGuestWishlist([]);
    setAppliedCoupon("");
    setActivePaymentSession(null);
    setView("home");
  };

  const updateProfileItem = async (input: { fullName: string; phone?: string }) => {
    if (backendOnline && getStoredAuth()) {
      try {
        const res = await updateProfileApi(input);
        setAuthUser(res.user);
        setCustomerSession((prev) => ({
          ...prev,
          name: res.user.fullName,
          phone: res.user.phone || "",
        }));
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof ApiClientError ? err.message : "Không thể cập nhật hồ sơ.",
        };
      }
    }
    setCustomerSession((prev) => ({
      ...prev,
      name: input.fullName,
      phone: input.phone || prev.phone,
    }));
    return { ok: true };
  };

  const changePasswordItem = async (input: { currentPassword: string; newPassword: string }) => {
    try {
      await changePasswordApi(input);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof ApiClientError ? err.message : "Không thể đổi mật khẩu.",
      };
    }
  };

  const sendEmailVerifyOtpItem = async () => {
    try {
      const res = await sendVerifyEmailOtpApi();
      return {
        ok: true,
        alreadyVerified: res.alreadyVerified,
        maskedEmail: res.maskedEmail,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof ApiClientError ? err.message : "Không thể gửi OTP xác thực.",
      };
    }
  };

  const confirmEmailVerifyOtpItem = async (otp: string) => {
    try {
      const res = await verifyEmailOtpApi(otp);
      setAuthUser((prev) => {
        if (!prev) return prev;
        const next = { ...prev, emailVerifiedAt: res.emailVerifiedAt };
        const stored = getStoredAuth();
        if (stored) saveStoredAuth(stored.token, next);
        return next;
      });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof ApiClientError ? err.message : "OTP không hợp lệ hoặc đã hết hạn.",
      };
    }
  };

  const toggleWishlist = async (uiProductId: number, apiProductId?: string) => {
    const matched = catalogProducts.find((p) => p.id === uiProductId);
    const targetId = apiProductId || matched?.apiProductId || String(uiProductId);

    if (backendOnline && getStoredAuth() && targetId.includes("-")) {
      try {
        const res = await toggleWishlistApi(targetId);
        setWishlistIds(res.productIds);
        return;
      } catch {
        // fallback locally if transient network error
      }
    }

    setWishlistIds((prev) => {
      const exists = prev.includes(targetId) || prev.includes(String(uiProductId));
      const next = exists
        ? prev.filter((id) => id !== targetId && id !== String(uiProductId))
        : [...prev, targetId];
      if (!customerSession.loggedIn) saveGuestWishlist(next);
      return next;
    });
  };

  const addAddressItem = async (addr: {
    recipient: string;
    phone: string;
    street: string;
    ward?: string;
    district: string;
    city: string;
    isDefault?: boolean;
  }) => {
    if (backendOnline && getStoredAuth()) {
      await addAddressApi({
        recipientName: addr.recipient,
        phone: addr.phone,
        streetAddress: addr.street,
        ward: addr.ward?.trim() || undefined,
        district: addr.district,
        province: addr.city,
        isDefault: addr.isDefault,
      });
      const fresh = await fetchAddressesApi();
      setCustomerSession((prev) => ({ ...prev, addresses: mapDbAddresses(fresh) }));
      return;
    }

    setCustomerSession((prev) => ({
      ...prev,
      addresses: [
        ...prev.addresses.map((a) => (addr.isDefault ? { ...a, isDefault: false } : a)),
        { ...addr, id: `addr-${Date.now()}`, isDefault: Boolean(addr.isDefault) },
      ],
    }));
  };

  const updateAddressItem = async (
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
  ) => {
    if (backendOnline && getStoredAuth()) {
      await updateAddressApi(addressId, {
        recipientName: addr.recipient,
        phone: addr.phone,
        streetAddress: addr.street,
        ward: addr.ward?.trim() || undefined,
        district: addr.district,
        province: addr.city,
        isDefault: addr.isDefault,
      });
      const fresh = await fetchAddressesApi();
      setCustomerSession((prev) => ({ ...prev, addresses: mapDbAddresses(fresh) }));
      return;
    }

    setCustomerSession((prev) => ({
      ...prev,
      addresses: prev.addresses.map((a) => {
        if (a.id === addressId) {
          return { ...a, ...addr, isDefault: addr.isDefault ?? a.isDefault };
        }
        return addr.isDefault ? { ...a, isDefault: false } : a;
      }),
    }));
  };

  const deleteAddressItem = async (addressId: string) => {
    if (backendOnline && getStoredAuth()) {
      await deleteAddressApi(addressId);
      const fresh = await fetchAddressesApi();
      setCustomerSession((prev) => ({ ...prev, addresses: mapDbAddresses(fresh) }));
      return;
    }

    setCustomerSession((prev) => ({
      ...prev,
      addresses: prev.addresses.filter((a) => a.id !== addressId),
    }));
  };

  const setDefaultAddressItem = async (addressId: string) => {
    if (backendOnline && getStoredAuth()) {
      await setDefaultAddressApi(addressId).catch(() => {});
      const fresh = await fetchAddressesApi().catch(() => null);
      if (fresh) {
        setCustomerSession((prev) => ({ ...prev, addresses: mapDbAddresses(fresh) }));
        return;
      }
    }
    setCustomerSession((prev) => ({
      ...prev,
      addresses: prev.addresses.map((a) => ({ ...a, isDefault: a.id === addressId })),
    }));
  };

  const refreshMyOrders = async (): Promise<StoreOrder[] | null> => {
    if (!backendOnline || !getStoredAuth()) return null;
    try {
      const dbOrders = await fetchMyOrdersApi();
      const mapped = mapDbOrders(dbOrders, customerSession.email, catalogProducts);
      setOrders(mapped);
      setLastOrder((prev) => {
        if (!prev) return prev;
        return mapped.find((o) => o.id === prev.id || o.apiOrderId === prev.apiOrderId) || prev;
      });
      return mapped;
    } catch {
      return null;
    }
  };

  const refreshMyReturns = async () => {
    if (!backendOnline || !getStoredAuth()) return;
    try {
      const dbReturns = await fetchMyReturnsApi();
      setReturnRequests(mapDbReturns(dbReturns));
    } catch {
      // ignore
    }
  };

  const ensureProductionOrder = (order: StoreOrder) => {
    setProductionOrders((current) => {
      if (current.some((po) => po.orderId === order.id)) return current;
      const defaultPartner = partners.find((p) => p.active) || partners[0];
      if (!defaultPartner) return current;
      const newPo = createProductionOrderFromStoreOrder(order, current, defaultPartner);
      return [newPo, ...current];
    });
  };

  const revokeOrderFromCustomer = async (
    orderId: string,
    reason: string,
  ): Promise<{ ok: boolean; pending?: boolean; message?: string }> => {
    const matchedOrder = orders.find((o) => o.id === orderId);
    if (matchedOrder?.apiOrderId) {
      if (!backendOnline || !getStoredAuth()) {
        return { ok: false, message: "Vui lòng kết nối lại và đăng nhập trước khi yêu cầu hủy." };
      }
      try {
        const result = await revokeOrderViaApi(matchedOrder.apiOrderId, reason, false);
        const freshOrders = await fetchMyOrdersApi();
        setOrders(mapDbOrders(freshOrders, customerSession.email, catalogProducts));
        return { ok: true, pending: result.pending };
      } catch (err) {
        return { ok: false, message: err instanceof ApiClientError ? err.message : "Không xác nhận được kết quả. Vui lòng tải lại đơn hàng." };
      }
    }

    const ts = formatNowTimestamp();
    setProductionOrders((current) =>
      current.map((po) =>
        po.orderId === orderId &&
        po.status !== "InProduction" &&
        po.status !== "Packed" &&
        po.status !== "Revoked"
          ? {
              ...po,
              status: "Revoked",
              updatedAt: ts,
              history: [
                ...po.history,
                {
                  id: `PSH-CUST-${Date.now()}`,
                  fromStatus: po.status,
                  toStatus: "Revoked",
                  actor: "Khách hàng yêu cầu hủy",
                  source: "Admin Reconciliation",
                  note: `Thu hồi lệnh in trước khi sản xuất - Lý do: ${reason}`,
                  timestamp: ts,
                },
              ],
            }
          : po,
      ),
    );
    return { ok: true };
  };

  const addToCart = async (
    item: Omit<CartSelectionItem, "key" | "isAvailable">,
  ): Promise<{ ok: boolean; error?: string }> => {
    const gKey = item.garmentKey || "crew-tee";
    const fKey = item.fabricKey || "compact-250";
    const fit = item.genderFit || "Unisex";
    const matchedProd =
      (item.apiProductId
        ? catalogProducts.find((p) => p.apiProductId === item.apiProductId)
        : undefined) || catalogProducts.find((p) => p.id === item.productId);
    const resolvedName = item.productName || matchedProd?.name || "";
    const resolvedApiProductId = item.apiProductId || matchedProd?.apiProductId;
    const resolvedImage = item.productImage || matchedProd?.image || "";
    const resolvedPrice =
      item.unitPrice ?? computeGarmentUnitPrice(matchedProd?.price || 299000, gKey, fKey, item.size);
    const key = `${item.productId}-${gKey}-${fKey}-${fit}-${item.color}-${item.size}-${item.printSide}`;

    if (backendOnline && getStoredAuth()) {
      const resolved = await resolveVariantForUiProduct(
        resolvedName,
        item.color,
        item.size,
        resolvedApiProductId,
      );
      if (!resolved.ok) {
        return { ok: false, error: resolved.message };
      }
      try {
        const cartRes = await addCartItemApi(resolved.variantId, item.quantity, {
          garmentKey: gKey,
          fabricKey: fKey,
          genderFit: fit,
          printSide: item.printSide,
          blankStyle: item.blankStyle,
        });
        setCartItems(mapDbCartItems(cartRes.items, catalogProducts));
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof ApiClientError ? err.message : "Không thể thêm sản phẩm vào giỏ hàng.",
        };
      }
    }

    setCartItems((current) => {
      const existing = current.find((entry) => entry.key === key);
      const next = existing
        ? current.map((entry) =>
            entry.key === key
              ? { ...entry, quantity: Math.min(99, entry.quantity + item.quantity) }
              : entry,
          )
        : [
            ...current,
            {
              ...item,
              apiProductId: resolvedApiProductId,
              productName: resolvedName || undefined,
              productImage: resolvedImage || undefined,
              garmentKey: gKey,
              fabricKey: fKey,
              genderFit: fit,
              unitPrice: resolvedPrice,
              key,
              isAvailable: true,
            },
          ];
      if (!customerSession.loggedIn) saveGuestCart(next);
      return next;
    });
    return { ok: true };
  };

  const updateCartQuantity = (key: string, quantity: number) => {
    const target = cartItems.find((c) => c.key === key);
    const clamped = Math.max(1, Math.min(99, quantity));
    setCartItems((prev) => {
      const next = prev.map((c) => (c.key === key ? { ...c, quantity: clamped } : c));
      if (!customerSession.loggedIn) saveGuestCart(next);
      return next;
    });
    if (backendOnline && getStoredAuth() && target?.apiCartItemId) {
      updateCartItemApi(target.apiCartItemId, clamped)
        .then((res) => setCartItems(mapDbCartItems(res.items, catalogProducts)))
        .catch(() => {
          fetchCartApi()
            .then((res) => setCartItems(mapDbCartItems(res.items, catalogProducts)))
            .catch(() => {});
        });
    }
  };

  const removeCartLine = (key: string) => {
    const target = cartItems.find((c) => c.key === key);
    setCartItems((prev) => {
      const next = prev.filter((c) => c.key !== key);
      if (!customerSession.loggedIn) saveGuestCart(next);
      return next;
    });
    if (backendOnline && getStoredAuth() && target?.apiCartItemId) {
      removeCartItemApi(target.apiCartItemId).catch(() => {});
    }
  };

  const placeOrder = async (input: CheckoutOrderInput) => {
    if (!customerSession.loggedIn) {
      setAuthPromptMessage("Vui lòng đăng nhập hoặc tạo tài khoản TeeCraft để hoàn tất thanh toán.");
      setPostLoginView("checkout");
      setView("account");
      return;
    }

    const gatewayCode =
      input.paymentMethod === "COD"
        ? "COD"
        : input.paymentMethod === "MoMo"
          ? "MOMO"
          : input.paymentMethod === "VietQR"
            ? "VIETQR"
            : "VNPAY";

    if (backendOnline && getStoredAuth()) {
      try {
        // 1. Respect explicit selectedAddressId when user chose a saved address
        const existingAddrs = await fetchAddressesApi();
        let targetAddrId =
          input.selectedAddressId && existingAddrs.some((a) => a.address_id === input.selectedAddressId)
            ? input.selectedAddressId
            : undefined;

        if (!targetAddrId) {
          const matchedByStreet = existingAddrs.find(
            (a) =>
              input.address.includes(a.street_address) &&
              a.recipient_name.toLowerCase() === input.customer.toLowerCase() &&
              a.phone === input.phone,
          );
          if (matchedByStreet) {
            targetAddrId = matchedByStreet.address_id;
          }
        }

        if (!targetAddrId) {
          const parts = input.address
            .split(",")
            .map((p) => p.trim())
            .filter(Boolean);
          const province = parts[parts.length - 1] || "TP. Hồ Chí Minh";
          const district = parts[parts.length - 2] || "Quận 1";
          const ward = parts.length >= 4 ? parts[parts.length - 3] : undefined;
          const streetAddress =
            parts.length >= 4
              ? parts.slice(0, parts.length - 3).join(", ")
              : parts[0] || input.address;

          const savedAddr = await addAddressApi({
            recipientName: input.customer,
            phone: input.phone,
            streetAddress,
            ward,
            district,
            province,
            isDefault: existingAddrs.length === 0,
          });
          targetAddrId = savedAddr.address_id;
          const freshAddrs = await fetchAddressesApi();
          setCustomerSession((prev) => ({ ...prev, addresses: mapDbAddresses(freshAddrs) }));
        }

        // 2. Ensure DB cart contains items if user added before API came up
        const currentDbCart = await fetchCartApi();
        if (currentDbCart.items.length === 0 && cartItems.length > 0) {
          for (const ci of cartItems) {
            const prod = catalogProducts.find((p) => p.id === ci.productId);
            const resolved = await resolveVariantForUiProduct(
              prod?.name || "",
              ci.color,
              ci.size,
              prod?.apiProductId,
            );
            if (!resolved.ok) {
              throw new Error(resolved.message);
            }
            await addCartItemApi(resolved.variantId, ci.quantity, {
              garmentKey: ci.garmentKey,
              fabricKey: ci.fabricKey,
              genderFit: ci.genderFit,
              printSide: ci.printSide,
              blankStyle: ci.blankStyle,
            });
          }
        }

        // 3. Create PendingPayment Order + Gateway Payment Session in PostgreSQL
        const co = await createCheckoutOrderApi({
          addressId: targetAddrId,
          shippingMethod: input.shippingMethod.toLowerCase().includes("nhanh")
            ? "EXPRESS"
            : "STANDARD",
          paymentGateway: gatewayCode,
          policyAccepted: true,
          ...(input.couponCode ? { couponCode: input.couponCode } : {}),
        });

        const orderAmount = Number(co.amount ?? co.totalAmount ?? input.total);
        const pendingLocal = createOrder({
          ...input,
          initialPaymentOutcome: "Pending",
        });
        const isCod = gatewayCode === "COD";
        const syncedOrder: StoreOrder = {
          ...pendingLocal,
          id: co.orderCode,
          apiOrderId: co.orderId,
          total: orderAmount,
          value: formatPrice(orderAmount),
          paymentStatus: "Pending",
          payment: isCod ? "Thu hộ khi nhận (COD)" : "Chờ thanh toán",
          status: isCod ? "Đã duyệt" : "Chờ thanh toán",
          canRevoke: true,
        };

        setOrders((current) => [syncedOrder, ...current]);
        setLastOrder(syncedOrder);

        if (isCod) {
          setCartItems([]);
          saveGuestCart([]);
          setAppliedCoupon("");
          ensureProductionOrder(syncedOrder);
          setView("confirmation");
          return;
        }

        setActivePaymentSession({
          orderId: co.orderCode,
          apiOrderId: co.orderId,
          orderCode: co.orderCode,
          amount: orderAmount,
          gateway: gatewayCode,
          qrPayload: co.qrPayload,
          paymentUrl: co.paymentUrl,
        });
        return;
      } catch (err) {
        const message =
          err instanceof ApiClientError || err instanceof Error
            ? err.message
            : "Không thể tạo đơn hàng trên máy chủ.";
        throw new Error(message);
      }
    }

    // Offline fallback
    const localPending = createOrder({
      ...input,
      initialPaymentOutcome: "Pending",
    });
    const isCodFallback = gatewayCode === "COD";
    localPending.status = isCodFallback ? "Đã duyệt" : "Chờ thanh toán";
    localPending.payment = isCodFallback ? "Thu hộ khi nhận (COD)" : "Chờ thanh toán";
    localPending.paymentStatus = "Pending";
    setOrders((current) => [localPending, ...current]);
    setLastOrder(localPending);
    if (isCodFallback) {
      setCartItems([]);
      saveGuestCart([]);
      setAppliedCoupon("");
      ensureProductionOrder(localPending);
      setView("confirmation");
      return;
    }
    setActivePaymentSession({
      orderId: localPending.id,
      orderCode: localPending.id,
      amount: localPending.total,
      gateway: gatewayCode,
      qrPayload: `TEECRAFT|${gatewayCode}|${localPending.id}|${localPending.total}`,
    });
  };

  const resolveActivePayment = async (outcome: "Success" | "Failed" | "Timeout") => {
    if (!activePaymentSession) return;
    const { orderCode, apiOrderId, gateway } = activePaymentSession;

    if (backendOnline && getStoredAuth() && apiOrderId) {
      await triggerPaymentOutcomeApi({
        orderCode,
        outcome,
        gateway,
      }).catch(() => {});

      const freshOrders = await fetchMyOrdersApi().catch(() => null);
      if (freshOrders) {
        const mapped = mapDbOrders(freshOrders, customerSession.email, catalogProducts);
        setOrders(mapped);
        const target = mapped.find((o) => o.id === orderCode) || mapped[0] || null;
        if (target) setLastOrder(target);
      }
    } else {
      const nextStatus = outcome === "Success" ? "Đã duyệt" : "Chờ thanh toán";
      const nextPayText = mapDbPaymentText(outcome);
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderCode
            ? { ...o, status: nextStatus, payment: nextPayText, paymentStatus: outcome }
            : o,
        ),
      );
      setLastOrder((prev) =>
        prev && prev.id === orderCode
          ? { ...prev, status: nextStatus, payment: nextPayText, paymentStatus: outcome }
          : prev,
      );
    }

    if (outcome === "Success") {
      setCartItems([]);
      saveGuestCart([]);
      setAppliedCoupon("");
      const curOrder = orders.find((o) => o.id === orderCode) || lastOrder;
      if (curOrder) {
        ensureProductionOrder({ ...curOrder, status: "Đã duyệt", paymentStatus: "Success" });
      }
    }

    setActivePaymentSession(null);
    setView("confirmation");
  };

  const closeActivePayment = () => {
    setActivePaymentSession(null);
    setView("confirmation");
  };

  const openRetryPayment = async (
    order: StoreOrder,
    gatewayOverride?: "VNPAY" | "MOMO" | "VIETQR" | "COD",
  ) => {
    const gw: "VNPAY" | "MOMO" | "VIETQR" | "COD" =
      gatewayOverride ||
      (order.paymentMethod === "COD"
        ? "COD"
        : order.paymentMethod === "MoMo"
          ? "MOMO"
          : order.paymentMethod === "VietQR"
            ? "VIETQR"
            : "VNPAY");

    let qrPayload = `TEECRAFT|${gw}|${order.id}|${order.total}`;
    if (backendOnline && getStoredAuth() && order.apiOrderId) {
      try {
        const res = await retryPaymentApi(order.apiOrderId, gw);
        if (gw === "COD") {
          const freshOrders = await fetchMyOrdersApi().catch(() => null);
          if (freshOrders) {
            const mapped = mapDbOrders(freshOrders, customerSession.email, catalogProducts);
            setOrders(mapped);
            const updated = mapped.find((o) => o.id === order.id) || order;
            setLastOrder(updated);
            ensureProductionOrder(updated);
          }
          setCartItems([]);
          saveGuestCart([]);
          setView("confirmation");
          return;
        }
        if (res.qrPayload) qrPayload = res.qrPayload;
      } catch (err) {
        console.warn("[TeeCraft] retryPayment failed:", err);
        return;
      }
    }

    if (gw === "COD") return;

    setLastOrder(order);
    setActivePaymentSession({
      orderId: order.id,
      apiOrderId: order.apiOrderId,
      orderCode: order.id,
      amount: order.total,
      gateway: gw,
      qrPayload,
    });
  };

  const value = useMemo<AppContextValue>(
    () => ({
      role,
      setRole,
      authUser,
      loginUser,
      registerUser,
      logoutUser,
      authPromptMessage,
      setAuthPromptMessage,
      postLoginView,
      setPostLoginView,
      view,
      setView,
      selected,
      setSelected,
      selectedArtist,
      openArtist,
      openProduct,
      catalogPreset,
      setCatalogPreset,
      openProductsWithFilter,
      trackingPrefill,
      setTrackingPrefill,
      returnPrefillOrderId,
      setReturnPrefillOrderId,
      activeInvoiceCode,
      openInvoice,
      activePolicySlug,
      openPolicy,
      catalogProducts,
      wishlistIds,
      toggleWishlist,
      isAuthHydrating,
      updateProfileItem,
      changePasswordItem,
      sendEmailVerifyOtpItem,
      confirmEmailVerifyOtpItem,
      cartItems,
      setCartItems,
      cartDrawerOpen,
      setCartDrawerOpen,
      addToCart,
      updateCartQuantity,
      removeCartLine,
      appliedCoupon,
      setAppliedCoupon,
      addAddressItem,
      updateAddressItem,
      deleteAddressItem,
      setDefaultAddressItem,
      refreshMyOrders,
      refreshMyReturns,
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
      backendOnline,
      backendProductCount,
      activePaymentSession,
      resolveActivePayment,
      closeActivePayment,
      openRetryPayment,
      placeOrder,
      ensureProductionOrder,
      revokeOrderFromCustomer,
    }),
    [
      role,
      authUser,
      isAuthHydrating,
      authPromptMessage,
      postLoginView,
      view,
      selected,
      catalogPreset,
      trackingPrefill,
      returnPrefillOrderId,
      activeInvoiceCode,
      activePolicySlug,
      catalogProducts,
      wishlistIds,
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
      appliedCoupon,
      backendOnline,
      backendProductCount,
      activePaymentSession,
      cartDrawerOpen,
      selectedArtist,
      setView,
      openProduct,
      openArtist,
      openProductsWithFilter,
      openInvoice,
      openPolicy,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("useApp must be used inside AppProvider");
  return value;
}
