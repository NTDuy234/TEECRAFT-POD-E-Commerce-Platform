import { Suspense, lazy, useMemo } from "react";
import { CartDrawer } from "../components/commerce/CartDrawer";
import { PaymentGatewayModal } from "../components/commerce/PaymentGatewayModal";
import { Footer } from "../components/layout/Footer";
import { Header } from "../components/layout/Header";
import { COLOR_SWATCHES, type Product } from "../data/products.mock";
import { Returns } from "../features/returns";
import { flyToCart } from "../utils/flyToCart";

const Admin = lazy(() =>
  import("../features/admin").then((m) => ({ default: m.Admin })),
);
const Designer = lazy(() =>
  import("../features/artwork").then((m) => ({ default: m.Designer })),
);
const Factory = lazy(() =>
  import("../features/factory").then((m) => ({ default: m.Factory })),
);
import {
  Account,
  ArtistCollection,
  Cart,
  Checkout,
  Confirmation,
  Detail,
  Home,
  Invoice,
  MyOrders,
  PolicyPage,
  type PolicySlug,
  Products,
} from "../features/storefront";
import { Tracking } from "../features/tracking";
import { AppProvider, useApp } from "./AppProvider";

function AppContent() {
  const {
    role,
    setRole,
    authUser,
    isAuthHydrating,
    loginUser,
    registerUser,
    logoutUser,
    authPromptMessage,
    setAuthPromptMessage,
    setPostLoginView,
    view,
    setView,
    selected,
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
  } = useApp();

  const product = useMemo(
    () => catalogProducts.find((item) => item.id === selected) || catalogProducts[0],
    [catalogProducts, selected],
  );

  const isLikedProduct = (p: Product) =>
    wishlistIds.includes(p.apiProductId || "") || wishlistIds.includes(String(p.id));

  const invoiceOrder = useMemo(() => {
    const cleanTarget = activeInvoiceCode.replace(/^#/, "").trim();
    if (!cleanTarget) return lastOrder || orders[0] || null;
    return (
      orders.find((o) => o.id.replace(/^#/, "") === cleanTarget || o.id === activeInvoiceCode) ||
      (lastOrder &&
      (lastOrder.id.replace(/^#/, "") === cleanTarget || lastOrder.id === activeInvoiceCode)
        ? lastOrder
        : null)
    );
  }, [activeInvoiceCode, lastOrder, orders]);

  const handleAddWithEffect = async (
    payload: Parameters<typeof addToCart>[0],
    originEl?: HTMLElement | null,
  ): Promise<{ ok: boolean; error?: string }> => {
    const matchedProd =
      (payload.apiProductId
        ? catalogProducts.find((p) => p.apiProductId === payload.apiProductId)
        : undefined) || catalogProducts.find((p) => p.id === payload.productId);
    const res = await addToCart(payload);
    if (!res || res.ok) {
      const flyImg = payload.productImage || matchedProd?.image;
      if (flyImg) {
        flyToCart(flyImg, originEl);
      }
    }
    return res || { ok: true };
  };

  const quickAdd = (id: number, prodObj?: Product, originEl?: HTMLElement | null) => {
    const targetProd = prodObj || catalogProducts.find((p) => p.id === id);
    if (targetProd && !catalogProducts.some((p) => p.id === targetProd.id)) {
      openProduct(targetProd.apiProductId || targetProd.id, targetProd);
    }
    return handleAddWithEffect(
      {
        productId: id,
        apiProductId: targetProd?.apiProductId,
        productName: targetProd?.name,
        productImage: targetProd?.image,
        color: COLOR_SWATCHES[0].name,
        colorHex: COLOR_SWATCHES[0].hex,
        size: "L",
        printSide: "Mặt trước",
        blankStyle: "Áo thun Cổ tròn (Unisex) - Cotton Compact 250gsm",
        garmentKey: "crew-tee",
        fabricKey: "compact-250",
        genderFit: "Unisex",
        unitPrice: targetProd?.price,
        quantity: 1,
      },
      originEl,
    );
  };

  const cartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const isPortalRouteLoading =
    isAuthHydrating &&
    ["/designer", "/factory", "/admin"].includes(window.location.pathname.replace(/\/+$/, ""));

  if (isPortalRouteLoading) {
    return (
      <div className="app">
        <div className="empty-state" style={{ padding: 64, textAlign: "center" }}>
          Đang xác thực phiên đăng nhập...
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <Header
        role={role}
        setRole={setRole}
        authUser={authUser}
        onLogout={logoutUser}
        cartCount={cartCount}
        setView={setView}
        view={view}
        demoMode={demoMode}
        setDemoMode={setDemoMode}
        backendOnline={backendOnline}
        backendProductCount={backendProductCount}
        catalogProducts={catalogProducts}
        onSelectProduct={(id, prodObj) => openProduct(prodObj?.apiProductId || id, prodObj)}
        onFilterProducts={openProductsWithFilter}
        onCartClick={() => setCartDrawerOpen(true)}
      />
      {role === "store" && view === "home" && (
        <Home
          catalogProducts={catalogProducts}
          onProducts={() => openProductsWithFilter({})}
          onFilterProducts={openProductsWithFilter}
          onSelectArtist={openArtist}
          onReturns={() => setView("returns")}
          onSelect={(id, prodObj) => openProduct(prodObj?.apiProductId || id, prodObj)}
          onAdd={quickAdd}
          wishlistIds={wishlistIds}
          onToggleWishlist={toggleWishlist}
          onUsePromo={(code) => setAppliedCoupon(code)}
        />
      )}
      {role === "store" && view === "products" && (
        <Products
          catalogProducts={catalogProducts}
          backendOnline={backendOnline}
          preset={catalogPreset}
          onConsumePreset={() => setCatalogPreset({})}
          onSelect={(id, prodObj) => openProduct(prodObj?.apiProductId || id, prodObj)}
          onSelectArtist={openArtist}
          onAdd={quickAdd}
          wishlistIds={wishlistIds}
          onToggleWishlist={toggleWishlist}
        />
      )}
      {role === "store" && view === "artist" && selectedArtist && (
        <ArtistCollection
          artistName={selectedArtist}
          catalogProducts={catalogProducts}
          backendOnline={backendOnline}
          onSelect={(id, prodObj) => openProduct(prodObj?.apiProductId || id, prodObj)}
          onAdd={quickAdd}
          onAllProducts={() => openProductsWithFilter({})}
          wishlistIds={wishlistIds}
          onToggleWishlist={toggleWishlist}
        />
      )}
      {role === "store" && view === "detail" && product && (
        <Detail
          key={product.apiProductId || product.id}
          product={product}
          catalogProducts={catalogProducts}
          backendOnline={backendOnline}
          loggedIn={customerSession.loggedIn}
          liked={isLikedProduct(product)}
          wishlistIds={wishlistIds}
          onToggleWishlist={toggleWishlist}
          onRequireLogin={() => {
            setAuthPromptMessage("Vui lòng đăng nhập để lưu yêu thích hoặc gửi đánh giá sản phẩm.");
            setPostLoginView("detail");
            setView("account");
          }}
          onAdd={handleAddWithEffect}
          onSelect={(id, prodObj) => openProduct(prodObj?.apiProductId || id, prodObj)}
          onSelectArtist={openArtist}
          onFilterProducts={openProductsWithFilter}
        />
      )}
      {role === "store" && view === "cart" && (
        <Cart
          items={cartItems}
          setItems={setCartItems}
          setView={setView}
          catalogProducts={catalogProducts}
          designItems={designItems}
          demoMode={demoMode}
          onUpdateQty={updateCartQuantity}
          onRemoveLine={removeCartLine}
          appliedCoupon={appliedCoupon}
          onApplyCoupon={(code) => setAppliedCoupon(code)}
          onProceedCheckout={() => {
            if (!customerSession.loggedIn) {
              setAuthPromptMessage(
                "Vui lòng đăng nhập hoặc tạo tài khoản TeeCraft để tiến hành thanh toán.",
              );
              setPostLoginView("checkout");
              setView("account");
              return;
            }
            setView("checkout");
          }}
        />
      )}
      {role === "store" && view === "checkout" && (
        <Checkout
          items={cartItems}
          customerSession={customerSession}
          catalogProducts={catalogProducts}
          designItems={designItems}
          appliedCoupon={appliedCoupon}
          onApplyCoupon={(code) => setAppliedCoupon(code)}
          onPlaceOrder={placeOrder}
          onGoCart={() => setView("cart")}
          onGoProducts={() => openProductsWithFilter({})}
        />
      )}
      {role === "store" && view === "confirmation" && lastOrder && (
        <Confirmation
          order={lastOrder}
          setOrder={setLastOrder}
          setOrders={setOrders}
          clearCart={() => setCartItems([])}
          onOrderSuccess={ensureProductionOrder}
          onRetryPayment={(ord) => openRetryPayment(ord)}
          onRefreshOrder={async () => {
            const fresh = await refreshMyOrders();
            return fresh?.find((o) => o.id === lastOrder.id || o.apiOrderId === lastOrder.apiOrderId) || null;
          }}
          onOpenInvoice={() => openInvoice(lastOrder.id)}
          setView={setView}
          demoMode={demoMode}
        />
      )}
      {role === "store" && view === "my-orders" && (
        <MyOrders
          orders={orders}
          catalogProducts={catalogProducts}
          setOrders={setOrders}
          setView={setView}
          onCancelOrder={revokeOrderFromCustomer}
          onRetryPayment={(ord) => openRetryPayment(ord)}
          onTrackOrder={(ord) => {
            setTrackingPrefill({ orderCode: ord.id, email: ord.email || customerSession.email });
            setView("tracking");
          }}
          onReturnOrder={(ord) => {
            setReturnPrefillOrderId(ord.id);
            setView("returns");
          }}
          onOpenInvoice={(ord) => openInvoice(ord.id)}
        />
      )}
      {role === "store" && view === "account" && (
        <Account
          session={customerSession}
          authUser={authUser}
          onLogin={loginUser}
          onRegister={registerUser}
          onLogout={logoutUser}
          onUpdateProfile={updateProfileItem}
          onChangePassword={changePasswordItem}
          onSendEmailVerifyOtp={sendEmailVerifyOtpItem}
          onConfirmEmailVerifyOtp={confirmEmailVerifyOtpItem}
          onAddAddress={addAddressItem}
          onUpdateAddress={updateAddressItem}
          onDeleteAddress={deleteAddressItem}
          onSetDefaultAddress={setDefaultAddressItem}
          setRole={setRole}
          setView={setView}
          authPromptMessage={authPromptMessage}
        />
      )}
      {role === "store" && view === "tracking" && (
        <Tracking
          setView={setView}
          orders={orders}
          returnRequests={returnRequests}
          demoMode={demoMode}
          backendOnline={backendOnline}
          loggedIn={customerSession.loggedIn}
          prefill={trackingPrefill}
          onConsumePrefill={() => setTrackingPrefill(null)}
        />
      )}
      {role === "store" && view === "returns" && (
        <Returns
          orders={orders}
          requests={returnRequests}
          setRequests={setReturnRequests}
          setView={setView}
          backendOnline={backendOnline}
          loggedIn={customerSession.loggedIn}
          prefillOrderId={returnPrefillOrderId}
          onConsumePrefill={() => setReturnPrefillOrderId(null)}
          onRefreshReturns={refreshMyReturns}
        />
      )}
      {role === "store" && view === "invoice" && (
        <Invoice
          order={invoiceOrder}
          onBack={() => setView("my-orders")}
          onShop={() => openProductsWithFilter({})}
        />
      )}
      {role === "store" && view === "policy" && (
        <PolicyPage
          slug={(activePolicySlug || "privacy") as PolicySlug}
          onShop={() => openProductsWithFilter({})}
          onSelectSlug={(s) => openPolicy(s)}
        />
      )}
      {role === "designer" && (
        <Suspense fallback={<div className="empty-state" style={{ padding: 48 }}>Đang tải không gian thiết kế...</div>}>
          <Designer
            items={designItems}
            setItems={setDesignItems}
            demoMode={demoMode}
            backendOnline={backendOnline}
            authUserName={authUser?.fullName}
            onOpenArtistShop={(artistName) => {
              setRole("store");
              openArtist(artistName);
            }}
          />
        </Suspense>
      )}
      {role === "factory" && (
        <Suspense fallback={<div className="empty-state" style={{ padding: 48 }}>Đang tải cổng Xưởng in...</div>}>
          <Factory
            authRole={authUser?.role}
            productionOrders={productionOrders}
            setProductionOrders={setProductionOrders}
            setOrders={setOrders}
            returnRequests={returnRequests}
            backendOnline={backendOnline}
            authUserName={authUser?.fullName}
          />
        </Suspense>
      )}
      {role === "admin" && (
        <Suspense fallback={<div className="empty-state" style={{ padding: 48 }}>Đang tải trung tâm Quản trị...</div>}>
          <Admin
            items={designItems}
            setItems={setDesignItems}
            approvalLogs={approvalLogs}
            setApprovalLogs={setApprovalLogs}
            orders={orders}
            setOrders={setOrders}
            partners={partners}
            setPartners={setPartners}
            productionOrders={productionOrders}
            setProductionOrders={setProductionOrders}
            webhookLogs={webhookLogs}
            setWebhookLogs={setWebhookLogs}
            returnRequests={returnRequests}
            setReturnRequests={setReturnRequests}
            demoMode={demoMode}
            setDemoMode={setDemoMode}
            backendOnline={backendOnline}
            authRole={authUser?.role}
            authUserName={authUser?.fullName}
          />
        </Suspense>
      )}
      {role === "store" && (
        <Footer
          setView={setView}
          onFilterProducts={openProductsWithFilter}
          onOpenPolicy={openPolicy}
        />
      )}
      <PaymentGatewayModal
        open={Boolean(activePaymentSession)}
        session={activePaymentSession}
        onResolve={resolveActivePayment}
        onClose={closeActivePayment}
      />
      {role === "store" && (
        <CartDrawer
          open={cartDrawerOpen}
          items={cartItems}
          catalogProducts={catalogProducts}
          onClose={() => setCartDrawerOpen(false)}
          onUpdateQty={updateCartQuantity}
          onRemoveLine={removeCartLine}
          onViewCart={() => {
            setCartDrawerOpen(false);
            setView("cart");
          }}
          onCheckout={() => {
            setCartDrawerOpen(false);
            if (!customerSession.loggedIn) {
              setAuthPromptMessage(
                "Vui lòng đăng nhập hoặc tạo tài khoản TeeCraft để tiến hành thanh toán.",
              );
              setPostLoginView("checkout");
              setView("account");
              return;
            }
            setView("checkout");
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}
