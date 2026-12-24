import type { Role } from "../app/navigation";

export type ApiRole = "CUSTOMER" | "DESIGNER" | "REVIEWER" | "OPS" | "ADMIN";

export type ApiAuthUser = {
  userId: string;
  email: string;
  fullName: string;
  phone?: string;
  emailVerifiedAt?: string | null;
  role: ApiRole;
};

export type ApiShopProduct = {
  product_id: string;
  design_id: string;
  design_version_id: string;
  title: string;
  base_price: string;
  status: string;
  published_at: string;
  category_name: string;
  category_slug: string;
  source_type?: string;
  description?: string;
  license?: string;
  designer_name: string;
  mockup_image_key: string;
  public_image_url?: string | null;
  placement: string;
  primary_color: string;
  blank_name: string;
  garment_key?: string;
  available_colors_json: unknown;
  rating_avg?: string;
  review_count?: number;
  sold_count?: number;
  mockup_colors?: string[];
};

export type ApiProductReview = {
  review_id: string;
  product_id: string;
  rating: number;
  comment: string;
  verified_purchase: boolean;
  created_at: string;
  author_name: string;
};

export type ApiReturnRecord = {
  return_request_id: string;
  order_id: string;
  order_code: string;
  total_amount: string;
  customer_email: string;
  item_summary?: string;
  item_image_url?: string | null;
  reason_code: string;
  reason_detail: string;
  resolution_type: "REFUND" | "REPRINT";
  fault_party: string | null;
  status: string;
  reject_reason: string | null;
  created_at: string;
  evidences: Array<{
    evidence_id: string;
    file_key: string;
    media_type: "IMAGE" | "VIDEO";
    file_size_bytes: number;
  }>;
};

export type ApiAddress = {
  address_id: string;
  recipient_name: string;
  phone: string;
  street_address: string;
  ward: string;
  district: string;
  province: string;
  is_default: boolean;
};

export type ApiCartItem = {
  cart_item_id: string;
  product_id: string;
  variant_id: string;
  design_version_id: string;
  garment_key?: string;
  fabric_key?: string;
  gender_fit?: string;
  print_side?: string;
  blank_style?: string;
  quantity: number;
  title: string;
  base_price: string;
  product_status: string;
  sku: string;
  size: string;
  color: string;
  price_delta: string;
  is_available: boolean;
  stock: number;
  unit_price: string;
  mockup_image_key?: string | null;
  public_image_url?: string | null;
};

export type ApiOrderRecord = {
  order_id: string;
  order_code: string;
  subtotal: string;
  shipping_fee: string;
  total_amount: string;
  status: string;
  approval_actor: string | null;
  shipping_address_snapshot: Record<string, unknown>;
  policy_accepted_at: string;
  created_at: string;
  payment_status: string | null;
  gateway: string | null;
  production_status: string | null;
  revoke_status?: "PENDING" | "ACCEPT" | "REJECT" | null;
  tracking_number: string | null;
  carrier_code: string | null;
  delivered_at: string | null;
  items: Array<{
    orderItemId: string;
    title: string;
    sku: string;
    size: string;
    color: string;
    garmentKey?: string;
    fabricKey?: string;
    genderFit?: string;
    printSide?: string;
    blankStyle?: string;
    unitPrice: number;
    quantity: number;
    imageUrl?: string | null;
  }>;
};

export type ApiErrorPayload = {
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, unknown>;
  };
};

export type ApiHealth = {
  ok: boolean;
  service: string;
  db: string;
  redis: string;
};

export type ApiTrackingVerifyResponse = {
  verified: boolean;
  order: {
    orderId: string;
    orderCode: string;
    status: string;
    totalAmount: number;
    shippingFee: number;
    createdAt: string;
    recipientMasked: {
      fullName: string;
      phone: string;
      province?: string;
    };
    items: Array<{
      order_item_id: string;
      title_snapshot: string;
      sku_snapshot: string;
      size_snapshot: string;
      color_snapshot: string;
      unit_price: string;
      quantity: number;
    }>;
  };
  production: {
    production_order_id: string;
    status: string;
    partner_order_id: string | null;
    partner_code: string;
  } | null;
  shipment: {
    shipment_id: string;
    carrier_code: string;
    tracking_number: string;
    tracking_url: string | null;
    status: string;
  } | null;
  timeline: Array<{
    stage: "ORDER" | "PRODUCTION" | "SHIPMENT";
    status: string;
    title: string;
    at: string;
  }>;
};

const STORAGE_TOKEN_KEY = "teecraft_auth_token";
const STORAGE_USER_KEY = "teecraft_auth_user";

export const API_BASE_URL = (
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_BASE_URL || ""
)
  .trim()
  .replace(/\/+$/, "");

export function resolveApiUrl(pathOrUrl?: string | null): string {
  if (!pathOrUrl) return "";
  if (
    pathOrUrl.startsWith("http://") ||
    pathOrUrl.startsWith("https://") ||
    pathOrUrl.startsWith("data:") ||
    pathOrUrl.startsWith("blob:")
  ) {
    return pathOrUrl;
  }
  const normalizedPath = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
}

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export function getStoredAuth(): { token: string; user: ApiAuthUser } | null {
  try {
    const token = window.localStorage.getItem(STORAGE_TOKEN_KEY);
    const rawUser = window.localStorage.getItem(STORAGE_USER_KEY);
    if (!token || !rawUser) return null;
    return { token, user: JSON.parse(rawUser) as ApiAuthUser };
  } catch {
    return null;
  }
}

export function saveStoredAuth(token: string, user: ApiAuthUser) {
  try {
    window.localStorage.setItem(STORAGE_TOKEN_KEY, token);
    window.localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(user));
  } catch {
    // ignore storage quota errors
  }
}

export function clearStoredAuth() {
  try {
    window.localStorage.removeItem(STORAGE_TOKEN_KEY);
    window.localStorage.removeItem(STORAGE_USER_KEY);
  } catch {
    // ignore
  }
}

export function roleToPortal(apiRole?: ApiRole): Role {
  switch (apiRole) {
    case "DESIGNER":
      return "designer";
    case "ADMIN":
    case "REVIEWER":
      return "admin";
    case "OPS":
      return "factory";
    default:
      return "store";
  }
}

export function canRoleAccessPortal(portal: Role, apiRole?: ApiRole | null): boolean {
  if (portal === "store") return true;
  if (!apiRole) return false;
  if (portal === "designer") return apiRole === "DESIGNER" || apiRole === "ADMIN";
  if (portal === "admin") return apiRole === "ADMIN" || apiRole === "REVIEWER";
  if (portal === "factory") return apiRole === "OPS" || apiRole === "ADMIN";
  return false;
}

async function requestJson<T>(
  path: string,
  init: RequestInit & { token?: string | null } = {},
): Promise<T> {
  const { token, headers, ...rest } = init;
  const authToken = token === undefined ? getStoredAuth()?.token : token;
  const resp = await fetch(resolveApiUrl(path), {
    ...rest,
    headers: {
      ...(rest.body && !(rest.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...(headers || {}),
    },
  });
  const payload = (await resp.json().catch(() => ({}))) as T & ApiErrorPayload;
  if (!resp.ok) {
    throw new ApiClientError(
      resp.status,
      payload?.error?.code || `HTTP_${resp.status}`,
      payload?.error?.message || `Yêu cầu API thất bại (${resp.status}).`,
    );
  }
  return payload;
}

export async function checkApiHealth(): Promise<ApiHealth | null> {
  try {
    const resp = await fetch(resolveApiUrl("/health"), { signal: AbortSignal.timeout(8000) });
    if (!resp.ok) return null;
    return (await resp.json()) as ApiHealth;
  } catch {
    return null;
  }
}

// ---- Auth ----
export async function loginApi(email: string, password: string) {
  const data = await requestJson<{ token: string; user: ApiAuthUser }>("/api/auth/login", {
    method: "POST",
    token: null,
    body: JSON.stringify({ email: email.trim(), password }),
  });
  saveStoredAuth(data.token, data.user);
  return data;
}

export async function registerApi(input: {
  email: string;
  phone?: string;
  fullName: string;
  password: string;
  consentNd13: boolean;
  roleCode?: "CUSTOMER" | "DESIGNER";
}) {
  const data = await requestJson<{ token: string; user: ApiAuthUser }>("/api/auth/register", {
    method: "POST",
    token: null,
    body: JSON.stringify(input),
  });
  saveStoredAuth(data.token, data.user);
  return data;
}

export async function fetchMeApi(): Promise<ApiAuthUser | null> {
  const stored = getStoredAuth();
  if (!stored) return null;
  try {
    const res = await requestJson<{ user: ApiAuthUser }>("/api/auth/me", { token: stored.token });
    return res.user;
  } catch (err) {
    if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
      clearStoredAuth();
    }
    return null;
  }
}

export async function updateProfileApi(input: { fullName: string; phone?: string }) {
  const data = await requestJson<{ token: string; user: ApiAuthUser }>("/api/auth/profile", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
  saveStoredAuth(data.token, data.user);
  return data;
}

export async function changePasswordApi(input: { currentPassword: string; newPassword: string }) {
  return requestJson<{ updated: boolean }>("/api/auth/change-password", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function sendVerifyEmailOtpApi() {
  return requestJson<{ sent?: boolean; alreadyVerified?: boolean; maskedEmail: string }>(
    "/api/auth/send-verify-email",
    { method: "POST" },
  );
}

export async function verifyEmailOtpApi(otp: string) {
  return requestJson<{ verified: boolean; emailVerifiedAt: string }>("/api/auth/verify-email", {
    method: "POST",
    body: JSON.stringify({ otp }),
  });
}

export async function forgotPasswordApi(email: string) {
  return requestJson<{ sent: boolean; maskedEmail: string; message: string }>(
    "/api/auth/forgot-password",
    {
      method: "POST",
      token: null,
      body: JSON.stringify({ email: email.trim() }),
    },
  );
}

export async function resetPasswordApi(input: { email: string; otp: string; newPassword: string }) {
  return requestJson<{ reset: boolean }>("/api/auth/reset-password", {
    method: "POST",
    token: null,
    body: JSON.stringify(input),
  });
}

// ---- Catalog, Reviews & Wishlist ----
export async function fetchShopCatalogStats(): Promise<{ total: number } | null> {
  try {
    const data = await requestJson<{ total: number }>("/api/shop/products?page=1&pageSize=1", {
      token: null,
    });
    return { total: data.total };
  } catch {
    return null;
  }
}

export async function fetchShopArtistsApi(): Promise<{
  items: Array<{ name: string; count: number }>;
}> {
  return requestJson<{ items: Array<{ name: string; count: number }> }>(`/api/shop/artists`, {
    token: null,
  });
}

export async function fetchShopProductsApi(filters: {
  search?: string;
  category?: string;
  artist?: string;
  color?: string;
  size?: string;
  garment?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  colorTone?: string;
  placement?: string;
  fabric?: string;
  printTech?: string;
  bestseller?: boolean;
  sort?: string;
  page?: number;
  pageSize?: number;
}): Promise<{ total: number; page: number; pageSize: number; items: ApiShopProduct[] }> {
  const qs = new URLSearchParams();
  if (filters.search?.trim()) qs.set("search", filters.search.trim());
  if (filters.category && filters.category !== "Tất cả") qs.set("category", filters.category);
  if (filters.artist && filters.artist !== "Tất cả") qs.set("artist", filters.artist);
  if (filters.color && filters.color !== "Tất cả") qs.set("color", filters.color);
  if (filters.size && filters.size !== "Tất cả") qs.set("size", filters.size);
  if (filters.garment && filters.garment !== "Tất cả phôi") qs.set("garment", filters.garment);
  if (typeof filters.minPrice === "number") qs.set("minPrice", String(filters.minPrice));
  if (typeof filters.maxPrice === "number") qs.set("maxPrice", String(filters.maxPrice));
  if (typeof filters.minRating === "number" && filters.minRating > 0) qs.set("minRating", String(filters.minRating));
  if (filters.colorTone && filters.colorTone !== "Tất cả") qs.set("colorTone", filters.colorTone);
  if (filters.placement && filters.placement !== "Tất cả") qs.set("placement", filters.placement);
  if (filters.fabric && filters.fabric !== "Tất cả") qs.set("fabric", filters.fabric);
  if (filters.printTech && filters.printTech !== "Tất cả") qs.set("printTech", filters.printTech);
  if (filters.bestseller) qs.set("bestseller", "true");
  if (filters.sort) qs.set("sort", filters.sort);
  qs.set("page", String(filters.page || 1));
  qs.set("pageSize", String(filters.pageSize || 12));
  return requestJson<{ total: number; page: number; pageSize: number; items: ApiShopProduct[] }>(
    `/api/shop/products?${qs.toString()}`,
    { token: null },
  );
}

export async function fetchShopProductDetailApi(productId: string) {
  return requestJson<
    ApiShopProduct & {
      description: string;
      license: string;
      brand: string;
      print_area: string;
      default_fabric?: string;
      public_image_url?: string | null;
      extra_images?: string[];
      variants: Array<{
        variant_id: string;
        sku: string;
        size: string;
        color: string;
        price_delta: string;
        stock: number;
        is_available: boolean;
      }>;
      reviews: ApiProductReview[];
      mockups?: Array<{
        color: string;
        image_key: string;
        placement: string;
        is_primary: boolean;
      }>;
    }
  >(`/api/shop/products/${productId}`, { token: null });
}

export type ApiGarmentMockupResult = {
  defaultImage: string | null;
  colorImages: Record<string, string>;
  images: string[];
};

export async function fetchProductGarmentMockupsApi(
  productId: string,
  garment: string,
  gender: string,
): Promise<ApiGarmentMockupResult> {
  const qs = new URLSearchParams({ garment, gender });
  return requestJson<ApiGarmentMockupResult>(
    `/api/shop/products/${encodeURIComponent(productId)}/garment-mockups?${qs.toString()}`,
    { token: null },
  );
}

export async function fetchAllProductGarmentMockupsApi(
  productId: string,
): Promise<{ items: Record<string, ApiGarmentMockupResult> }> {
  return requestJson<{ items: Record<string, ApiGarmentMockupResult> }>(
    `/api/shop/products/${encodeURIComponent(productId)}/garment-mockups?all=1`,
    { token: null },
  );
}

export async function fetchProductReviewsApi(productId: string) {
  return requestJson<{ ratingAvg: number; reviewCount: number; items: ApiProductReview[] }>(
    `/api/shop/products/${productId}/reviews`,
    { token: null },
  );
}

export async function submitProductReviewApi(
  productId: string,
  input: { rating: number; comment: string },
) {
  return requestJson<{ review: ApiProductReview; ratingAvg: number; reviewCount: number; items: ApiProductReview[] }>(
    `/api/shop/products/${productId}/reviews`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export async function fetchWishlistApi() {
  return requestJson<{ productIds: string[]; items: Array<Record<string, unknown>> }>("/api/wishlist");
}

export async function toggleWishlistApi(productId: string) {
  return requestJson<{ liked: boolean; productIds: string[]; items: Array<Record<string, unknown>> }>(
    "/api/wishlist/toggle",
    {
      method: "POST",
      body: JSON.stringify({ productId }),
    },
  );
}

export type VariantResolveResult =
  | { ok: true; variantId: string; stock: number; productId: string }
  | { ok: false; code: "PRODUCT_NOT_IN_DB" | "VARIANT_UNAVAILABLE" | "OUT_OF_STOCK"; message: string };

export async function resolveVariantForUiProduct(
  productName: string,
  color: string,
  size: string,
  apiProductId?: string,
): Promise<VariantResolveResult> {
  try {
    let targetId = apiProductId;
    if (!targetId) {
      const listRes = await requestJson<{
        items: Array<{ product_id: string; title: string }>;
      }>(`/api/shop/products?search=${encodeURIComponent(productName)}&page=1&pageSize=20`, {
        token: null,
      });
      const target = listRes.items.find(
        (item) => item.title.trim().toLowerCase() === productName.trim().toLowerCase(),
      );
      targetId = target?.product_id;
    }
    if (!targetId) {
      return {
        ok: false,
        code: "PRODUCT_NOT_IN_DB",
        message: `Mẫu "${productName}" hiện chưa xuất bản hoặc đã bị gỡ khỏi cửa hàng.`,
      };
    }

    const detail = await requestJson<{
      variants: Array<{ variant_id: string; size: string; color: string; is_available: boolean; stock: number }>;
    }>(`/api/shop/products/${targetId}`, { token: null });

    const exact = detail.variants.find((v) => v.size === size && v.color === color);
    if (!exact || !exact.is_available) {
      return {
        ok: false,
        code: "VARIANT_UNAVAILABLE",
        message: `Phiên bản ${color} / Size ${size} của "${productName}" hiện không khả dụng.`,
      };
    }
    if (exact.stock <= 0) {
      return {
        ok: false,
        code: "OUT_OF_STOCK",
        message: `Phiên bản ${color} / Size ${size} của "${productName}" hiện đã hết hàng.`,
      };
    }
    return { ok: true, variantId: exact.variant_id, stock: exact.stock, productId: targetId };
  } catch {
    return {
      ok: false,
      code: "PRODUCT_NOT_IN_DB",
      message: "Không thể kiểm tra biến thể sản phẩm từ máy chủ.",
    };
  }
}

// ---- Addresses ----
export async function fetchAddressesApi(): Promise<ApiAddress[]> {
  const res = await requestJson<{ items: ApiAddress[] }>("/api/addresses");
  return res.items;
}

export async function addAddressApi(input: {
  recipientName: string;
  phone: string;
  streetAddress: string;
  ward?: string;
  district: string;
  province: string;
  isDefault?: boolean;
}): Promise<ApiAddress> {
  return requestJson<ApiAddress>("/api/addresses", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateAddressApi(
  addressId: string,
  input: {
    recipientName: string;
    phone: string;
    streetAddress: string;
    ward?: string;
    district: string;
    province: string;
    isDefault?: boolean;
  },
): Promise<ApiAddress> {
  return requestJson<ApiAddress>(`/api/addresses/${addressId}`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export async function deleteAddressApi(addressId: string) {
  return requestJson<{ deleted: boolean; addressId: string }>(`/api/addresses/${addressId}`, {
    method: "DELETE",
  });
}

export async function setDefaultAddressApi(addressId: string): Promise<ApiAddress> {
  return requestJson<ApiAddress>(`/api/addresses/${addressId}/default`, {
    method: "PATCH",
  });
}

// ---- Cart ----
export async function fetchCartApi(): Promise<{ cartId: string; items: ApiCartItem[] }> {
  return requestJson<{ cartId: string; items: ApiCartItem[] }>("/api/cart");
}

export async function addCartItemApi(
  variantId: string,
  quantity: number,
  options?: {
    garmentKey?: string;
    fabricKey?: string;
    genderFit?: string;
    printSide?: string;
    blankStyle?: string;
  },
) {
  return requestJson<{ cartId: string; items: ApiCartItem[] }>("/api/cart/items", {
    method: "POST",
    body: JSON.stringify({ variantId, quantity, ...(options || {}) }),
  });
}

export async function updateCartItemApi(cartItemId: string, quantity: number) {
  return requestJson<{ cartId: string; items: ApiCartItem[] }>(`/api/cart/items/${cartItemId}`, {
    method: "PATCH",
    body: JSON.stringify({ quantity }),
  });
}

export async function removeCartItemApi(cartItemId: string) {
  return requestJson<{ cartId: string; items: ApiCartItem[] }>(`/api/cart/items/${cartItemId}`, {
    method: "DELETE",
  });
}

export async function clearCartApi() {
  return requestJson<{ cartId: string; items: ApiCartItem[] }>("/api/cart", {
    method: "DELETE",
  });
}

// ---- Checkout, Payment & Orders ----
export async function createCheckoutOrderApi(input: {
  addressId: string;
  shippingMethod: "STANDARD" | "EXPRESS";
  paymentGateway: "VNPAY" | "MOMO" | "VIETQR" | "COD";
  policyAccepted: boolean;
  couponCode?: string;
}) {
  return requestJson<{
    orderId: string;
    orderCode: string;
    paymentId: string;
    amount?: number;
    totalAmount: number;
    status?: string;
    paymentStatus?: string;
    gateway: "VNPAY" | "MOMO" | "VIETQR" | "COD";
    paymentUrl: string;
    qrPayload?: string;
    idempotencyKey: string;
  }>("/api/checkout", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function triggerPaymentOutcomeApi(input: {
  orderCode: string;
  outcome: "Success" | "Failed" | "Timeout";
  gateway: string;
}) {
  return requestJson<{
    accepted: boolean;
    paymentStatus: "Success" | "Failed" | "Timeout";
    orderStatus: string;
  }>("/api/payments/sandbox/trigger", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function retryPaymentApi(orderId: string, gatewayCode: "VNPAY" | "MOMO" | "VIETQR" | "COD") {
  return requestJson<{
    paymentId: string;
    idempotencyKey: string;
    paymentUrl: string;
    qrPayload?: string;
    gatewayRef: string;
  }>(`/api/orders/${orderId}/retry-payment`, {
    method: "POST",
    body: JSON.stringify({ gateway: gatewayCode }),
  });
}

export async function fetchMyOrdersApi(): Promise<ApiOrderRecord[]> {
  const res = await requestJson<{ items: ApiOrderRecord[] }>("/api/orders/mine");
  return res.items;
}

export async function revokeOrderViaApi(orderId: string, reason: string, requestReview = false) {
  return requestJson<{ canceled: boolean; pending?: boolean; orderCode: string; productionStatus?: string }>(
    `/api/orders/${orderId}/revoke`,
    {
      method: "POST",
      body: JSON.stringify({ reason, requestReview }),
    },
  );
}

// ---- OTP Tracking ----
export async function requestTrackingOtpApi(orderCode: string, email: string) {
  return requestJson<{
    sent: boolean;
    orderCode: string;
    maskedEmail: string;
    expiresInSeconds: number;
  }>("/api/track/request-otp", {
    method: "POST",
    token: null,
    body: JSON.stringify({ orderCode: orderCode.replace(/^#/, ""), email }),
  });
}

export async function verifyTrackingOtpApi(orderCode: string, email: string, otp: string) {
  return requestJson<ApiTrackingVerifyResponse>("/api/track/verify-otp", {
    method: "POST",
    token: null,
    body: JSON.stringify({ orderCode: orderCode.replace(/^#/, ""), email, otp }),
  });
}

export async function fetchOrderTimelineApi(orderId: string) {
  return requestJson<Omit<ApiTrackingVerifyResponse, "verified">>(`/api/orders/${orderId}/timeline`);
}

// ---- Returns (P4 Customer After-Sales) ----
export async function fetchMyReturnsApi(): Promise<ApiReturnRecord[]> {
  const res = await requestJson<{ items: ApiReturnRecord[] }>("/api/returns");
  return res.items;
}

export async function submitReturnMultipartApi(formData: FormData) {
  return requestJson<{
    returnRequestId: string;
    orderId: string;
    status: string;
    evidenceCount: number;
  }>("/api/returns", {
    method: "POST",
    body: formData,
  });
}

// ---- Staff Finance & Portal APIs (Chặng C) ----
export type ApiDesignerMeta = {
  categories: Array<{ category_id: string; name: string; slug: string }>;
  tags: Array<{ tag_id: string; name: string; slug: string }>;
  blankProducts: Array<{
    blank_product_id: string;
    name: string;
    brand: string;
    base_color: string;
    available_colors_json: unknown;
    print_area: string;
    print_area_spec_json: unknown;
    garment_key?: string;
    category?: string;
    default_fabric?: string;
    retail_price_delta?: string;
    base_cost?: string;
  }>;
};

export type ApiDesignerDesign = {
  design_id: string;
  title: string;
  description: string | null;
  base_price: string;
  source_type: string;
  license: string;
  status: "Draft" | "Submitted" | "UnderReview" | "Published" | "Rejected" | "TakenDown";
  published_at: string | null;
  created_at: string;
  updated_at: string;
  designer_name: string;
  category_name: string;
  category_id: string;
  version_id: string | null;
  version_no: number | null;
  file_key: string | null;
  file_hash: string | null;
  file_format: string | null;
  width_px: number | null;
  height_px: number | null;
  dpi: number | null;
  reason_code: string | null;
  reason_detail: string | null;
  mockup_id: string | null;
  mockup_image_key?: string | null;
  blank_product_id: string | null;
  blank_name: string | null;
  mockup_color: string | null;
  mockup_placement: "FRONT" | "BACK" | null;
  mockup_scale: string | null;
  mockup_offset_x: string | null;
  mockup_offset_y: string | null;
  sold_count: number;
  versions: Array<{ versionNo: number; createdAt: string; resolution: string; dpi: number }>;
};

export type ApiDesignerEarnings = {
  designerName: string;
  summary: {
    onHoldAmount: number;
    availableAmount: number;
    settledAmount: number;
    clawbackAmount: number;
    totalUnitsSold: number;
    minThreshold: number;
  };
  ledgerEntries: Array<{
    ledger_entry_id: string;
    order_code: string;
    entry_type: string;
    direction: "CREDIT" | "DEBIT";
    amount: string;
    settlement_status: string;
    hold_until: string | null;
    note: string | null;
    created_at: string;
  }>;
  payouts: Array<{
    payout_id: string;
    period_month: string;
    gross_royalty: string;
    clawback_amount: string;
    net_amount: string;
    min_threshold: string;
    status: string;
    bank_ref: string | null;
    paid_at: string | null;
    note: string | null;
    created_at: string;
  }>;
};

export type ApiApprovalQueueItem = {
  approval_id: string;
  status: "Pending" | "Approved" | "Rejected";
  checklist_json: Record<string, unknown> | null;
  reason_code: string | null;
  reason_detail: string | null;
  reviewed_at: string | null;
  created_at: string;
  design_version_id: string;
  version_no: number;
  file_key: string;
  file_hash: string;
  dpi: number;
  width_px: number;
  height_px: number;
  design_id: string;
  title: string;
  description: string | null;
  license_declaration: string;
  design_status: string;
  base_price: string;
  mockup_image_key?: string | null;
  tags: string[];
  designer_name: string;
  designer_email: string;
  reviewer_name: string;
};

export type ApiProductionOrderRow = {
  revoke_reason?: string | null;
  production_order_id: string;
  order_id: string;
  is_reprint?: boolean;
  order_code: string;
  order_status: string;
  total_amount?: string;
  shipping_address_snapshot?: Record<string, unknown>;
  partner_id: string;
  partner_name: string;
  partner_code: string;
  partner_order_id: string | null;
  status: string;
  retry_count: number;
  next_retry_at: string | null;
  last_error: string | null;
  packed_at: string | null;
  created_at: string;
  updated_at: string;
  items?: Array<{
    title: string;
    sku: string;
    color: string;
    size: string;
    quantity: number;
    printArea: string;
    printSide?: string;
    blankStyle?: string;
    fileKey: string;
    imageUrl?: string | null;
  }>;
  history?: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    source: string;
    note: string | null;
    createdAt: string;
  }>;
};

export type ApiShipmentRow = {
  shipment_id: string;
  order_id: string;
  order_code: string;
  order_status: string;
  total_amount: string;
  shipping_fee?: string;
  shipping_address_snapshot?: Record<string, unknown>;
  production_order_id: string;
  carrier_code: string;
  tracking_number: string;
  tracking_url: string | null;
  status: string;
  failed_attempts: number;
  last_failure_reason: string | null;
  fault_party: string | null;
  insured_value: string;
  reship_fee: string;
  shipped_at: string | null;
  delivered_at: string | null;
  created_at: string;
  updated_at: string;
  history?: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    source: string;
    location: string | null;
    description: string | null;
    occurredAt: string;
  }>;
};

export type ApiFinanceOverview = {
  ledgerSummary: Array<{
    entry_type: string;
    party_type: string;
    direction: string;
    settlement_status: string;
    tx_count: number;
    total_amount: string;
  }>;
  recentLedger: Array<{
    ledger_entry_id: string;
    order_id: string;
    order_code: string;
    party_type: string;
    party_id: string | null;
    entry_type: string;
    direction: "CREDIT" | "DEBIT";
    amount: string;
    settlement_status: "ON_HOLD" | "AVAILABLE" | "SETTLED" | "CANCELED";
    hold_until: string | null;
    note: string | null;
    created_at: string;
  }>;
  payouts: Array<{
    payout_id: string;
    designer_profile_id: string;
    display_name: string;
    email: string;
    period_month: string;
    gross_royalty: string;
    clawback_amount: string;
    net_amount: string;
    min_threshold: string;
    status: string;
    bank_ref: string | null;
    paid_at: string | null;
    note: string | null;
  }>;
  settlements: Array<{
    settlement_id: string;
    partner_type: "FACTORY" | "CARRIER";
    partner_code: string;
    period_start: string;
    period_end: string;
    gross_payable?: string;
    debit_note_clawback?: string;
    carrier_claim_recovered?: string;
    gross_amount?: string;
    debit_note_amount?: string;
    claim_amount?: string;
    net_payable: string;
    status: string;
    note: string | null;
  }>;
  faultStats: Array<{ fault_party: string; request_count: number }>;
};

// Designer P1
export async function fetchDesignerMetaApi() {
  return requestJson<ApiDesignerMeta>("/api/designer/meta");
}

export async function fetchDesignerDesignsApi(status?: string) {
  const q = status && status !== "ALL" ? `?status=${encodeURIComponent(status)}` : "";
  return requestJson<{ items: ApiDesignerDesign[] }>(`/api/designer/designs${q}`);
}

export async function uploadDesignerArtworkApi(formData: FormData) {
  return requestJson<{
    designId: string;
    versionId: string;
    versionNo: number;
    fileKey: string;
    fileHash: string;
    format: string;
    widthPx: number;
    heightPx: number;
    dpi: number;
    signedPreviewUrl: string;
  }>("/api/designer/designs/upload", {
    method: "POST",
    body: formData,
  });
}

export async function saveDesignerMockupApi(
  designId: string,
  input: {
    blankProductId: string;
    placement: "FRONT" | "BACK";
    color: string;
    scale?: number;
    offsetX?: number;
    offsetY?: number;
    rotationDeg?: number;
    isPrimary?: boolean;
  },
) {
  return requestJson<{ mockupId: string; imageKey: string; renderDurationMs: number }>(
    `/api/designer/designs/${designId}/mockups`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export async function submitDesignerDesignApi(
  designId: string,
  input: { basePrice: number; license: string },
) {
  return requestJson<{ designId: string; status: string; approvalId: string }>(
    `/api/designer/designs/${designId}/submit`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export async function deleteDesignerDesignApi(designId: string) {
  return requestJson<{ deleted: boolean; designId: string }>(
    `/api/designer/designs/${designId}`,
    { method: "DELETE" },
  );
}

export async function fetchDesignerSignedUrlApi(designId: string) {
  return requestJson<{ url: string; expiresInSeconds: number }>(
    `/api/designer/designs/${designId}/signed-url`,
  );
}

export async function fetchDesignerEarningsApi() {
  return requestJson<ApiDesignerEarnings>("/api/designer/earnings");
}

// Admin Review SHTT & Catalog Seed (P1 + P3)
export async function fetchReviewDesignsApi(status?: string) {
  const q = status ? `?status=${encodeURIComponent(status)}` : "";
  return requestJson<{ items: ApiApprovalQueueItem[] }>(`/api/admin/review/designs${q}`);
}

export async function fetchReviewSignedUrlApi(approvalId: string) {
  return requestJson<{
    approvalId: string;
    title: string;
    versionNo: number;
    fileKey: string;
    url: string;
    expiresInSeconds: number;
  }>(`/api/admin/review/designs/${approvalId}/signed-url`);
}

export async function approveReviewDesignApi(
  approvalId: string,
  input: { checklist: Record<string, boolean>; note?: string },
) {
  return requestJson<{ approved: boolean; designId: string }>(
    `/api/admin/review/designs/${approvalId}/approve`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export async function rejectReviewDesignApi(
  approvalId: string,
  input: { reasonCode: string; reasonDetail: string; checklist?: Record<string, boolean> },
) {
  return requestJson<{ rejected: boolean; designId: string }>(
    `/api/admin/review/designs/${approvalId}/reject`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export async function takedownReviewDesignApi(
  designId: string,
  input: { reasonCode: string; reasonDetail: string; evidenceUrl?: string },
) {
  return requestJson<{
    designId: string;
    status: string;
    reasonCode: string;
    affectedOrders: Array<{ orderId: string; orderCode: string; action: string }>;
  }>(`/api/admin/review/designs/${designId}/takedown`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function fetchReviewLogsApi() {
  return requestJson<{
    items: Array<{
      approval_log_id: string;
      approval_id: string;
      actor_role: string;
      actor_name: string;
      action: string;
      from_status: string | null;
      to_status: string;
      evidence_url: string | null;
      note: string | null;
      created_at: string;
      design_title: string | null;
      design_id: string | null;
      version_no: number | null;
    }>;
  }>("/api/admin/review/logs");
}

export async function fetchAdminVariantsApi() {
  return requestJson<{
    items: Array<{
      variant_id: string;
      sku: string;
      size: string;
      color: string;
      price_delta: string;
      stock: number;
      is_available: boolean;
      product_title: string;
      base_price: string;
      product_status: string;
    }>;
  }>("/api/admin/variants");
}

export async function updateAdminVariantApi(
  variantId: string,
  input: { isAvailable?: boolean; stock?: number },
) {
  return requestJson<Record<string, unknown>>(`/api/admin/variants/${variantId}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export type ApiScrapedCandidate = {
  title: string;
  description: string;
  categorySlug: string;
  basePrice: number;
  sourceUrl: string;
  imageUrl: string;
  galleryImageUrls: string[];
  license: string;
  brand?: string;
};

export async function scrapeAdminCatalogPreviewApi(input: {
  url?: string;
  rawHtml?: string;
  limit?: number;
  categorySlug?: string;
}) {
  return requestJson<{
    strategy: string;
    sourceOrigin: string;
    scrapedAt: string;
    items: ApiScrapedCandidate[];
    warnings: string[];
  }>("/api/admin/catalog/scrape-preview", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function importAdminCatalogSeedApi(
  items: Array<{
    title: string;
    description?: string;
    categorySlug?: string;
    basePrice: number;
    sourceUrl: string;
    license: string;
    imageUrl?: string;
    galleryImageUrls?: string[];
  }>,
) {
  return requestJson<{
    imported: number;
    skipped: number;
    imagesPersisted?: number;
    warnings?: string[];
  }>("/api/admin/catalog/seed", {
    method: "POST",
    body: JSON.stringify({ items }),
  });
}

// Admin Orders & Factory / Ops Production (P2 + P3)
export async function fetchAdminOrdersApi(status?: string) {
  const q = status && status !== "ALL" ? `?status=${encodeURIComponent(status)}` : "";
  return requestJson<{
    items: Array<{
      order_id: string;
      order_code: string;
      total_amount: string;
      status: string;
      approval_actor: string | null;
      shipping_address_snapshot: Record<string, unknown>;
      created_at: string;
      customer_name: string;
      customer_email: string;
      customer_phone: string | null;
      payment_status: string | null;
      gateway: string | null;
    }>;
  }>(`/api/admin/orders${q}`);
}

export async function dispatchOrderToFactoryApi(orderId: string) {
  return requestJson<{ productionOrderId: string; status: string; duplicate: boolean }>(
    `/api/admin/orders/${orderId}/dispatch`,
    { method: "POST" },
  );
}

export type FactoryEarning = {
  production_order_id: string;
  order_code: string;
  partner_name: string;
  is_reprint: boolean;
  gross: string;
  deduction: string;
};

export function fetchFactoryEarningsApi() {
  return requestJson<{ items: FactoryEarning[] }>("/api/admin/factory/earnings");
}

export function decideFactoryRevokeApi(orderId: string, productionId: string, accept: boolean) {
  return requestJson<{ canceled: boolean; refund?: { status: string } | null }>("/api/admin/factory/revoke-decision", {
    method: "POST",
    body: JSON.stringify({ orderId, productionId, accept }),
  });
}

export async function fetchProductionOrdersApi(status?: string) {
  const q = status && status !== "ALL" ? `?status=${encodeURIComponent(status)}` : "";
  return requestJson<{ items: ApiProductionOrderRow[] }>(`/api/admin/production/orders${q}`);
}

export async function fetchProductionPrintFilesApi(productionOrderId: string) {
  return requestJson<{
    productionOrderId: string;
    orderCode: string;
    files: Array<{
      productionItemId: string;
      title: string;
      sku: string;
      color: string;
      size: string;
      quantity: number;
      printArea: string;
      fileKey: string;
      url: string;
      expiresInSeconds: number;
    }>;
  }>(`/api/admin/production/${productionOrderId}/signed-url`);
}

export async function advanceProductionOrderApi(
  productionOrderId: string,
  input: { status: "Acknowledged" | "InProduction" | "Packed"; note?: string },
) {
  return requestJson<{ accepted: boolean; fromStatus: string; toStatus: string }>(
    `/api/admin/production/${productionOrderId}/advance`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export async function retryProductionOrderApi(productionOrderId: string, note: string) {
  return requestJson<{ order: Record<string, unknown> }>(
    `/api/admin/production/${productionOrderId}/retry`,
    { method: "POST", body: JSON.stringify({ note }) },
  );
}

export async function failoverProductionOrderApi(
  productionOrderId: string,
  input: { newPartnerId: string; reconciliationNote: string },
) {
  return requestJson<{ order: Record<string, unknown> }>(
    `/api/admin/production/${productionOrderId}/failover`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export async function fetchAdminWebhooksApi(productionOrderId?: string) {
  const q = productionOrderId ? `?productionOrderId=${encodeURIComponent(productionOrderId)}` : "";
  return requestJson<{
    items: Array<{
      webhook_log_id: string;
      production_order_id: string;
      direction: "OUTBOUND" | "INBOUND";
      event_type: string;
      event_id: string | null;
      idempotency_key: string | null;
      http_status: number | null;
      attempt_no: number;
      status: string;
      created_at: string;
      partner_code: string | null;
    }>;
  }>(`/api/admin/webhooks${q}`);
}

export async function fetchAdminPartnersApi() {
  return requestJson<{
    items: Array<{
      partner_id: string;
      name: string;
      code: string;
      api_base_url: string;
      priority: number;
      status: "ACTIVE" | "INACTIVE";
      created_at: string;
    }>;
  }>("/api/admin/partners");
}

// Admin Shipments, Returns & Finance (P4)
export async function fetchAdminShipmentsApi() {
  return requestJson<{ items: ApiShipmentRow[] }>("/api/admin/shipments");
}

export async function advanceAdminShipmentApi(
  shipmentId: string,
  input: {
    status: "PickedUp" | "InTransit" | "Delivered" | "DeliveryFailed";
    location?: string;
    description?: string;
  },
) {
  return requestJson<{
    accepted: boolean;
    toStatus?: string;
    failedAttempts?: number;
    alertG4Triggered?: boolean;
  }>(`/api/admin/shipments/${shipmentId}/advance`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function reshipAdminShipmentApi(
  shipmentId: string,
  faultParty: "CUSTOMER" | "CARRIER" | "FACTORY" | "DESIGNER_TEECRAFT",
) {
  return requestJson<{ reshipped: boolean; shipmentId: string; status: string }>(
    `/api/admin/shipments/${shipmentId}/reship`,
    { method: "POST", body: JSON.stringify({ faultParty }) },
  );
}

export async function fetchAdminReturnsApi(status?: string) {
  const q = status ? `?status=${encodeURIComponent(status)}` : "";
  return requestJson<{ items: ApiReturnRecord[] }>(`/api/admin/returns${q}`);
}

export async function fetchReturnEvidenceSignedUrlApi(evidenceId: string) {
  return requestJson<{ url: string; expiresInSeconds: number }>(
    `/api/admin/returns/evidence/${evidenceId}/signed-url`,
  );
}

export async function decideAdminReturnApi(
  returnRequestId: string,
  input: {
    decision: "APPROVE" | "REJECT";
    faultParty?: "FACTORY" | "CARRIER" | "DESIGNER_TEECRAFT" | "CUSTOMER";
    resolutionType?: "REFUND" | "REPRINT";
    refundType?: "FULL" | "PARTIAL";
    refundAmount?: number;
    rejectReason?: string;
  },
) {
  return requestJson<Record<string, unknown>>(`/api/admin/returns/${returnRequestId}/decision`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function fetchFinanceOverviewApi() {
  return requestJson<ApiFinanceOverview>("/api/admin/finance/overview");
}

export async function releaseEscrowT7Api(asOf?: string) {
  return requestJson<{ releasedCount: number; totalReleasedAmount: number }>(
    "/api/admin/finance/release-escrow",
    {
      method: "POST",
      body: JSON.stringify(asOf ? { asOf } : {}),
    },
  );
}

export async function runMonthlyPayoutsApi(periodMonth?: string) {
  return requestJson<{ periodMonth: string; minThreshold: number; payouts: unknown[] }>(
    "/api/admin/finance/payouts/run",
    {
      method: "POST",
      body: JSON.stringify(periodMonth ? { periodMonth } : {}),
    },
  );
}

export async function createPartnerSettlementApi(input: {
  partnerType: "FACTORY" | "CARRIER";
  partnerCode: string;
  periodStart: string;
  periodEnd: string;
}) {
  return requestJson<{ settlement: Record<string, unknown> }>("/api/admin/finance/settlements", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function markPayoutPaidApi(payoutId: string, bankRef?: string) {
  return requestJson<{ payout: Record<string, unknown> }>(
    `/api/admin/finance/payouts/${encodeURIComponent(payoutId)}/pay`,
    {
      method: "POST",
      body: JSON.stringify(bankRef ? { bankRef } : {}),
    },
  );
}

export async function advancePartnerSettlementApi(settlementId: string) {
  return requestJson<{ settlement: Record<string, unknown> }>(
    `/api/admin/finance/settlements/${encodeURIComponent(settlementId)}/advance`,
    {
      method: "POST",
    },
  );
}
