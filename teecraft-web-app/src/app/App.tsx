import { useMemo } from "react";
import { Header } from "../components/layout/Header";
import { Footer } from "../components/layout/Footer";
import { COLOR_SWATCHES, products } from "../data/products.mock";
import { Admin } from "../features/admin";
import { Designer } from "../features/artwork";
import { Factory } from "../features/factory";
import {
  Account,
  Cart,
  Checkout,
  Confirmation,
  Detail,
  Home,
  MyOrders,
  Products,
} from "../features/storefront";
import { Tracking } from "../features/tracking";
import { Returns } from "../features/returns";
import { AppProvider, useApp } from "./AppProvider";

function AppContent() {
  const {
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
  } = useApp();

  const product = useMemo(
    () => products.find((item) => item.id === selected) || products[0],
    [selected],
  );

  const openProduct = (id: number) => {
    setSelected(id);
    setView("detail");
    window.scrollTo(0, 0);
  };

  const quickAdd = (id: number) =>
    addToCart({
      productId: id,
      color: COLOR_SWATCHES[0].name,
      colorHex: COLOR_SWATCHES[0].hex,
      size: "L",
      printSide: "Mặt trước",
      blankStyle: "Áo thun Cổ tròn",
      quantity: 1,
    });

  const cartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="app">
      <Header
        role={role}
        setRole={setRole}
        cartCount={cartCount}
        setView={setView}
        view={view}
        demoMode={demoMode}
        setDemoMode={setDemoMode}
      />
      {role === "store" && view === "home" && (
        <Home onProducts={() => setView("products")} onSelect={openProduct} onAdd={quickAdd} />
      )}
      {role === "store" && view === "products" && (
        <Products onSelect={openProduct} onAdd={quickAdd} />
      )}
      {role === "store" && view === "detail" && (
        <Detail product={product} onAdd={addToCart} onSelect={openProduct} />
      )}
      {role === "store" && view === "cart" && (
        <Cart items={cartItems} setItems={setCartItems} setView={setView} demoMode={demoMode} />
      )}
      {role === "store" && view === "checkout" && (
        <Checkout
          items={cartItems}
          customerSession={customerSession}
          onPlaceOrder={placeOrder}
        />
      )}
      {role === "store" && view === "confirmation" && lastOrder && (
        <Confirmation
          order={lastOrder}
          setOrder={setLastOrder}
          setOrders={setOrders}
          clearCart={() => setCartItems([])}
          setView={setView}
          demoMode={demoMode}
        />
      )}
      {role === "store" && view === "my-orders" && (
        <MyOrders orders={orders} setOrders={setOrders} setView={setView} />
      )}
      {role === "store" && view === "account" && (
        <Account
          session={customerSession}
          setSession={setCustomerSession}
          setView={setView}
        />
      )}
      {role === "store" && view === "tracking" && (
        <Tracking
          setView={setView}
          orders={orders}
          returnRequests={returnRequests}
          demoMode={demoMode}
        />
      )}
      {role === "store" && view === "returns" && (
        <Returns
          orders={orders}
          requests={returnRequests}
          setRequests={setReturnRequests}
          setView={setView}
        />
      )}
      {role === "designer" && (
        <Designer items={designItems} setItems={setDesignItems} demoMode={demoMode} />
      )}
      {role === "factory" && (
        <Factory
          productionOrders={productionOrders}
          setProductionOrders={setProductionOrders}
          setOrders={setOrders}
          returnRequests={returnRequests}
        />
      )}
      {role === "admin" && (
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
        />
      )}
      {role === "store" && <Footer setView={setView} />}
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
