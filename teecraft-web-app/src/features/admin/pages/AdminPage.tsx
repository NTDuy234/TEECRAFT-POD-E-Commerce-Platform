import { useCallback, useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { DesignItem } from "../../../domain/design";
import type { StoreOrder } from "../../../domain/order";
import type {
  ApprovalLog,
  PartnerConfig,
  ProductionOrder,
  WebhookLog,
} from "../../../domain/fulfillment";
import type { ReturnRequest } from "../../../domain/return-request";
import { formatPrice } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { DataTable } from "../../../components/ui/DataTable";
import { PaginationBar } from "../../../components/ui/PaginationBar";
import { DashboardShell } from "../../../components/layout/DashboardShell";
import {
  dispatchOrderToFactoryApi,
  fetchAdminOrdersApi,
  fetchAdminPartnersApi,
  fetchAdminReturnsApi,
  fetchAdminShipmentsApi,
  fetchAdminWebhooksApi,
  fetchFinanceOverviewApi,
  fetchProductionOrdersApi,
  fetchReviewDesignsApi,
  fetchReviewLogsApi,
  revokeOrderViaApi,
} from "../../../services/api.client";
import {
  mapApiAdminOrderToStoreOrder,
  mapApiApprovalToUiDesign,
  mapApiFinanceToUi,
  mapApiPartnerToUi,
  mapApiProductionOrderToUi,
  mapApiReturnRecordToAdminUi,
  mapApiReviewLogToUi,
  mapApiShipmentToUi,
  mapApiWebhookLogToUi,
} from "../../../services/staff.adapter";
import { createProductionOrderFromStoreOrder } from "../../fulfillment";
import {
  initialDesignerPayouts,
  initialLedgerEntries,
  initialPartnerSettlements,
  initialShipments,
} from "../../../data/finance.mock";
import { P3CatalogSeedPanel } from "../components/P3CatalogSeedPanel";
import { P3ModerationPanel } from "../components/P3ModerationPanel";
import { P3ProductionPanel } from "../components/P3ProductionPanel";
import { P3WebhookPartnerPanel } from "../components/P3WebhookPartnerPanel";
import { P4ShipmentsPanel } from "../components/P4ShipmentsPanel";
import { P4ReturnsPanel } from "../components/P4ReturnsPanel";
import { P4FinancePanel } from "../components/P4FinancePanel";

export function Admin({
  items,
  setItems,
  approvalLogs,
  setApprovalLogs,
  orders,
  setOrders,
  partners,
  setPartners,
  productionOrders,
  setProductionOrders,
  webhookLogs,
  setWebhookLogs,
  returnRequests,
  setReturnRequests,
  demoMode,
  setDemoMode,
  backendOnline = false,
  authRole,
  authUserName,
}: {
  items: DesignItem[];
  setItems: Dispatch<SetStateAction<DesignItem[]>>;
  approvalLogs: ApprovalLog[];
  setApprovalLogs: Dispatch<SetStateAction<ApprovalLog[]>>;
  orders: StoreOrder[];
  setOrders: Dispatch<SetStateAction<StoreOrder[]>>;
  partners: PartnerConfig[];
  setPartners: Dispatch<SetStateAction<PartnerConfig[]>>;
  productionOrders: ProductionOrder[];
  setProductionOrders: Dispatch<SetStateAction<ProductionOrder[]>>;
  webhookLogs: WebhookLog[];
  setWebhookLogs: Dispatch<SetStateAction<WebhookLog[]>>;
  returnRequests: ReturnRequest[];
  setReturnRequests: Dispatch<SetStateAction<ReturnRequest[]>>;
  demoMode: boolean;
  setDemoMode: Dispatch<SetStateAction<boolean>>;
  backendOnline?: boolean;
  authRole?: string;
  authUserName?: string;
}) {
  const [active, setActive] = useState("Tổng quan");
  const [orderDetail, setOrderDetail] = useState<string | null>(null);
  const [orderQuery, setOrderQuery] = useState("");
  const [orderStatus, setOrderStatus] = useState("Tất cả trạng thái");
  const [ordersPage, setOrdersPage] = useState(1);
  const [reconcilePoId, setReconcilePoId] = useState<string | null>(null);
  const [shipmentRecords, setShipmentRecords] = useState(initialShipments);
  const [ledgerEntries, setLedgerEntries] = useState(initialLedgerEntries);
  const [designerPayouts, setDesignerPayouts] = useState(initialDesignerPayouts);
  const [partnerSettlements, setPartnerSettlements] = useState(initialPartnerSettlements);
  const [orderActionError, setOrderActionError] = useState("");

  const isReviewer = authRole === "REVIEWER";
  const canReview = authRole === "ADMIN" || isReviewer || !authRole;
  const canOps = authRole === "ADMIN" || authRole === "OPS" || !authRole;

  const refreshAdminPortalData = useCallback(async () => {
    if (!backendOnline) return;
    const [revRes, revLogRes, ordRes, poRes, prtRes, whRes, shpRes, retRes, finRes] =
      await Promise.allSettled([
        canReview ? fetchReviewDesignsApi() : Promise.resolve(null),
        canReview ? fetchReviewLogsApi() : Promise.resolve(null),
        canOps ? fetchAdminOrdersApi() : Promise.resolve(null),
        canOps ? fetchProductionOrdersApi() : Promise.resolve(null),
        canOps ? fetchAdminPartnersApi() : Promise.resolve(null),
        canOps ? fetchAdminWebhooksApi() : Promise.resolve(null),
        canOps ? fetchAdminShipmentsApi() : Promise.resolve(null),
        canReview || canOps ? fetchAdminReturnsApi() : Promise.resolve(null),
        canOps ? fetchFinanceOverviewApi() : Promise.resolve(null),
      ]);

    if (revRes.status === "fulfilled" && revRes.value) {
      setItems(revRes.value.items.map((r, i) => mapApiApprovalToUiDesign(r, i)));
    }
    if (revLogRes.status === "fulfilled" && revLogRes.value) {
      setApprovalLogs(revLogRes.value.items.map(mapApiReviewLogToUi));
    }
    if (ordRes.status === "fulfilled" && ordRes.value) {
      setOrders(ordRes.value.items.map(mapApiAdminOrderToStoreOrder));
    }
    if (poRes.status === "fulfilled" && poRes.value) {
      setProductionOrders(poRes.value.items.map((r, i) => mapApiProductionOrderToUi(r, i)));
    }
    let resolvedPartners = partners;
    if (prtRes.status === "fulfilled" && prtRes.value) {
      resolvedPartners = prtRes.value.items.map((r, i) => mapApiPartnerToUi(r, i));
      setPartners(resolvedPartners);
    }
    if (whRes.status === "fulfilled" && whRes.value) {
      setWebhookLogs(whRes.value.items.map((r, i) => mapApiWebhookLogToUi(r, i, resolvedPartners)));
    }
    if (shpRes.status === "fulfilled" && shpRes.value) {
      setShipmentRecords(shpRes.value.items.map(mapApiShipmentToUi));
    }
    if (retRes.status === "fulfilled" && retRes.value) {
      setReturnRequests(retRes.value.items.map((r, i) => mapApiReturnRecordToAdminUi(r, i)));
    }
    if (finRes.status === "fulfilled" && finRes.value) {
      const mapped = mapApiFinanceToUi(finRes.value);
      setLedgerEntries(mapped.ledgerEntries);
      setDesignerPayouts(mapped.payouts);
      setPartnerSettlements(mapped.settlements);
    }
  }, [backendOnline, canOps, canReview]);

  useEffect(() => {
    void refreshAdminPortalData();
  }, [refreshAdminPortalData]);

  const paidOrdersTotal = orders
    .filter((o) => !["Đã hủy", "Đã hoàn tiền", "Chờ thanh toán"].includes(o.status))
    .reduce((sum, o) => sum + (o.total || 0), 0);
  const monthlyRevenueLabel = backendOnline
    ? paidOrdersTotal >= 1_000_000
      ? `${(paidOrdersTotal / 1_000_000).toLocaleString("vi-VN", {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })} tr ₫`
      : formatPrice(paidOrdersTotal)
    : "486,2 tr ₫";

  const pendingApprovalsCount = items.filter(
    (item) => item.status === "Chờ duyệt" || item.status === "Đang kiểm duyệt",
  ).length;
  const failedFinalCount = productionOrders.filter((po) => po.status === "FailedFinal").length;
  const inProductionCount = productionOrders.filter((po) => po.status === "InProduction").length;
  const packedCount = productionOrders.filter((po) => po.status === "Packed").length;
  const failedWebhookCount = webhookLogs.filter((log) => log.status === "Failed").length;
  const g4FailCount = shipmentRecords.filter(
    (s) => s.failedAttempts >= 3 || s.status === "Giao thất bại",
  ).length;
  const onHoldLedgerCount = ledgerEntries.filter((e) => e.settlementStatus === "ON_HOLD").length;

  const filteredOrders = orders.filter(
    (order) =>
      (order.id.toLowerCase().includes(orderQuery.toLowerCase()) ||
        order.customer.toLowerCase().includes(orderQuery.toLowerCase())) &&
      (orderStatus === "Tất cả trạng thái" || order.status === orderStatus),
  );

  const pageHeader = (title: string, description: string, action = "Xuất báo cáo") => (
    <div className="dash-head admin-page-head">
      <div>
        <p>Hệ thống quản trị TeeCraft</p>
        <h1>{title}</h1>
        <span>{description}</span>
      </div>
      <button
        className="outline"
        onClick={() => window.alert(`${action}: dữ liệu đã được cập nhật.`)}
      >
        {action}
      </button>
    </div>
  );

  const createProductionOrder = async (order: StoreOrder) => {
    setOrderActionError("");
    if (backendOnline && order.apiOrderId) {
      try {
        await dispatchOrderToFactoryApi(order.apiOrderId);
        await refreshAdminPortalData();
        setActive("Đơn sản xuất");
      } catch (err) {
        setOrderActionError(
          err instanceof Error ? err.message : "Không thể điều phối đơn sang xưởng.",
        );
      }
      return;
    }
    if (!productionOrders.some((record) => record.orderId === order.id)) {
      const defaultPartner = partners.find((p) => p.active) || partners[0];
      const newPo = createProductionOrderFromStoreOrder(order, productionOrders, defaultPartner);
      setProductionOrders((current) => [newPo, ...current]);
    }
    setOrders((current) =>
      current.map((item) => (item.id === order.id ? { ...item, status: "Đã duyệt" } : item)),
    );
    setActive("Đơn sản xuất");
  };

  const handleCancelOrderAdmin = async (order: StoreOrder) => {
    setOrderActionError("");
    if (backendOnline && order.apiOrderId) {
      try {
        await revokeOrderViaApi(order.apiOrderId, "OPS_ADMIN_CANCEL");
        await refreshAdminPortalData();
      } catch (err) {
        setOrderActionError(err instanceof Error ? err.message : "Không thể hủy đơn hàng.");
      }
      return;
    }
    setOrders((current) =>
      current.map((item) => (item.id === order.id ? { ...item, status: "Đã hủy" } : item)),
    );
  };

  const syncOrderStatus = (orderId: string, nextStatus: string) => {
    setOrders((current) =>
      current.map((item) => (item.id === orderId ? { ...item, status: nextStatus } : item)),
    );
  };

  const markOrderRefunded = (orderId: string) => {
    setOrders((current) =>
      current.map((item) =>
        item.id === orderId
          ? {
              ...item,
              status: "Đã hoàn tiền",
              payment: "Đã hoàn tiền",
              paymentStatus: "Refunded",
            }
          : item,
      ),
    );
  };

  const openReconcileModal = (poId: string) => {
    setReconcilePoId(poId);
    setActive("Kết nối xưởng in");
  };

  const ADMIN_ORDER_STATUS_TABS = [
    "Tất cả trạng thái",
    "Chờ thanh toán",
    "Đã duyệt",
    "Đang in",
    "Đã đóng gói",
    "Đang giao",
    "Hoàn tất",
    "Đã hủy",
    "Đã hoàn tiền",
  ] as const;

  const renderPanelContent = () => {
    if (active === "Duyệt thiết kế") {
      return (
        <P3ModerationPanel
          items={items}
          setItems={setItems}
          approvalLogs={approvalLogs}
          setApprovalLogs={setApprovalLogs}
          productionOrders={productionOrders}
          setProductionOrders={setProductionOrders}
          partners={partners}
          setWebhookLogs={setWebhookLogs}
          setOrders={setOrders}
          demoMode={demoMode}
          setDemoMode={setDemoMode}
          backendOnline={backendOnline}
          onRefreshReview={refreshAdminPortalData}
        />
      );
    }

    if (active === "Đơn hàng") {
      return (
        <>
          {pageHeader(
            "Quản lý đơn hàng",
            "Theo dõi thanh toán, sản phẩm và chuyển đơn hợp lệ sang bộ phận sản xuất.",
          )}
          <section className="admin-surface admin-data-section">
            <div className="tc-shopee-tabs" style={{ marginBottom: "16px" }}>
              {ADMIN_ORDER_STATUS_TABS.map((statusTab) => {
                const tabCount =
                  statusTab === "Tất cả trạng thái"
                    ? orders.length
                    : orders.filter((o) => o.status === statusTab).length;
                return (
                  <button
                    key={statusTab}
                    type="button"
                    className={orderStatus === statusTab ? "active" : ""}
                    onClick={() => {
                      setOrderStatus(statusTab);
                      setOrdersPage(1);
                    }}
                  >
                    <span>{statusTab === "Tất cả trạng thái" ? "Tất cả" : statusTab}</span>
                    <em className="tc-tab-count">{tabCount}</em>
                  </button>
                );
              })}
            </div>
            <div className="admin-toolbar">
              <label>
                <Icon name="search" size={16} />
                <input
                  value={orderQuery}
                  onChange={(event) => {
                    setOrderQuery(event.target.value);
                    setOrdersPage(1);
                  }}
                  placeholder="Tìm mã đơn hoặc khách hàng..."
                />
              </label>
              <select
                value={orderStatus}
                onChange={(event) => {
                  setOrderStatus(event.target.value);
                  setOrdersPage(1);
                }}
              >
                {ADMIN_ORDER_STATUS_TABS.map((statusOption) => (
                  <option key={statusOption} value={statusOption}>
                    {statusOption}
                  </option>
                ))}
              </select>
            </div>
            {orderActionError && (
              <div className="p3-conflict-box" style={{ marginBottom: "14px" }}>
                <b>Lỗi thao tác đơn hàng:</b> {orderActionError}
              </div>
            )}
            <DataTable>
              <div className="admin-order-row admin-table-head">
                <span>Mã đơn</span>
                <span>Khách hàng</span>
                <span>Sản phẩm</span>
                <span>SL</span>
                <span>Giá trị</span>
                <span>Thanh toán</span>
                <span>Đơn hàng</span>
                <span />
              </div>
              {filteredOrders.slice((ordersPage - 1) * 10, ordersPage * 10).map((order) => (
                <div
                  className={`admin-order-row ${orderDetail === order.id ? "selected" : ""}`}
                  key={order.id}
                >
                  <span>
                    <b>{order.id}</b>
                    <small>{order.date}</small>
                  </span>
                  <span>
                    <b>{order.customer}</b>
                    <small>{order.contact}</small>
                  </span>
                  <span>{order.product}</span>
                  <b>{order.quantity}</b>
                  <strong>{order.value}</strong>
                  <i
                    className={
                      order.payment === "Thành công" || order.payment === "Đã thanh toán"
                        ? "status-ok"
                        : order.payment === "Chờ đối soát" || order.payment === "Chờ thanh toán"
                          ? "status-warn"
                          : order.payment === "Đã hoàn tiền"
                            ? "status-neutral"
                            : "status-fail"
                    }
                  >
                    {order.payment}
                  </i>
                  <i className="order-status">{order.status}</i>
                  <button
                    className="icon-button"
                    aria-label={`Xem chi tiết ${order.id}`}
                    onClick={() => setOrderDetail(orderDetail === order.id ? null : order.id)}
                  >
                    <Icon name="eye" size={17} />
                  </button>
                  {orderDetail === order.id && (
                    <div className="order-detail-strip">
                      <div>
                        <span>Thông tin khách hàng</span>
                        <b>{order.customer}</b>
                        <small>
                          {order.phone} - {order.email}
                        </small>
                        <small>{order.address}</small>
                      </div>
                      <div>
                        <span>Giao hàng & thanh toán</span>
                        <b>{order.shippingMethod}</b>
                        <small>{order.paymentMethod}</small>
                      </div>
                      <div>
                        <span>Sản phẩm trong đơn</span>
                        {order.lines.map((line) => (
                          <span
                            className="admin-order-line"
                            key={`${line.productId}-${line.color}-${line.size}`}
                          >
                            <b>{line.name}</b>
                            <small>
                              {line.color} / {line.size} - SL {line.quantity} - 
                              {formatPrice(line.unitPrice * line.quantity)}
                            </small>
                          </span>
                        ))}
                      </div>
                      <div>
                        <span>Tổng thanh toán</span>
                        <b>{formatPrice(order.total)}</b>
                        <small>
                          {order.status} - {order.date}
                        </small>
                        {order.status === "Đã duyệt" && (
                          <span className="order-production-actions">
                            <button
                              className="approve-button production-create"
                              onClick={() => void createProductionOrder(order)}
                            >
                              Điều phối sản xuất
                            </button>
                            <button
                              className="reject-button"
                              onClick={() => void handleCancelOrderAdmin(order)}
                            >
                              Hủy đơn
                            </button>
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </DataTable>
            <PaginationBar
              page={ordersPage}
              totalItems={filteredOrders.length}
              pageSize={10}
              onPageChange={setOrdersPage}
              itemLabel="đơn hàng"
            />
          </section>
        </>
      );
    }

    if (active === "Đơn sản xuất") {
      return (
        <P3ProductionPanel
          productionOrders={productionOrders}
          setProductionOrders={setProductionOrders}
          partners={partners}
          webhookLogs={webhookLogs}
          setWebhookLogs={setWebhookLogs}
          setOrders={setOrders}
          onOpenReconcile={openReconcileModal}
          demoMode={demoMode}
          setDemoMode={setDemoMode}
          backendOnline={backendOnline}
          onRefreshProduction={refreshAdminPortalData}
        />
      );
    }

    if (active === "Kết nối xưởng in") {
      return (
        <P3WebhookPartnerPanel
          webhookLogs={webhookLogs}
          setWebhookLogs={setWebhookLogs}
          productionOrders={productionOrders}
          setProductionOrders={setProductionOrders}
          partners={partners}
          setPartners={setPartners}
          setOrders={setOrders}
          reconcilePoId={reconcilePoId}
          setReconcilePoId={setReconcilePoId}
          demoMode={demoMode}
          setDemoMode={setDemoMode}
          backendOnline={backendOnline}
          onRefreshAll={refreshAdminPortalData}
        />
      );
    }

    if (active === "Danh mục & Biến thể") {
      return <P3CatalogSeedPanel backendOnline={backendOnline} onRefreshAll={refreshAdminPortalData} />;
    }

    if (active === "Vận chuyển") {
      return (
        <P4ShipmentsPanel
          shipments={shipmentRecords}
          setShipments={setShipmentRecords}
          onSyncOrderStatus={syncOrderStatus}
          backendOnline={backendOnline}
          onRefreshAll={refreshAdminPortalData}
        />
      );
    }

    if (active === "Đổi trả & hoàn tiền") {
      return (
        <P4ReturnsPanel
          returnRequests={returnRequests}
          setReturnRequests={setReturnRequests}
          onOrderRefunded={markOrderRefunded}
          backendOnline={backendOnline}
          onRefreshAll={refreshAdminPortalData}
        />
      );
    }

    if (active === "Tài chính & Đối soát") {
      return (
        <P4FinancePanel
          ledgerEntries={ledgerEntries}
          setLedgerEntries={setLedgerEntries}
          payouts={designerPayouts}
          setPayouts={setDesignerPayouts}
          settlements={partnerSettlements}
          setSettlements={setPartnerSettlements}
          backendOnline={backendOnline}
          onRefreshAll={refreshAdminPortalData}
        />
      );
    }

    return (
      <>
        {pageHeader(
          "Tổng quan vận hành",
          "Theo dõi toàn bộ hoạt động kiểm duyệt thiết kế, đơn hàng, sản xuất và sau bán hàng.",
        )}
        <div className="metric-grid admin admin-overview-metrics">
          {[
            [
              "Mẫu chờ duyệt",
              String(pendingApprovalsCount).padStart(2, "0"),
              "Hồ sơ thiết kế mới",
            ],
            [
              "Đơn đang sản xuất",
              String(inProductionCount).padStart(2, "0"),
              "Đang in tại xưởng",
            ],
            [
              "Đơn cần xử lý lỗi",
              String(failedFinalCount).padStart(2, "0"),
              "Cần kiểm tra & điều phối",
            ],
            [
              "Đơn đã đóng gói",
              String(packedCount).padStart(2, "0"),
              "Sẵn sàng bàn giao giao vận",
            ],
            ["Tổng đơn hàng", String(orders.length).padStart(2, "0"), "Đang theo dõi trên hệ thống"],
            [
              "Doanh thu tháng",
              monthlyRevenueLabel,
              backendOnline ? "Tổng giá trị đơn hàng hợp lệ" : "+8,2% so với kỳ trước",
            ],
          ].map((x, i) => (
            <div className={i === 5 ? "accent" : ""} key={x[0]}>
              <span>{x[0]}</span>
              <b>{x[1]}</b>
              <small>{x[2]}</small>
            </div>
          ))}
        </div>
        <div className="dashboard-grid admin-content">
          <section className="panel">
            <div className="panel-head">
              <div>
                <p>Cần xử lý</p>
                <h2>Đơn hàng mới nhất</h2>
              </div>
              <button onClick={() => setActive("Đơn hàng")}>Xem tất cả</button>
            </div>
            <div className="overview-order-list">
              {orders.slice(0, 4).map((order) => (
                <button key={order.id} onClick={() => setActive("Đơn hàng")}>
                  <span>
                    <b>{order.id}</b>
                    <small>{order.customer}</small>
                  </span>
                  <span>{order.product}</span>
                  <strong>{order.value}</strong>
                  <i>{order.status}</i>
                </button>
              ))}
            </div>
          </section>
          <section className="panel attention">
            <div className="panel-head">
              <div>
                <p>Hàng đợi</p>
                <h2>Cần chú ý ngay</h2>
              </div>
            </div>
            {[
              [String(pendingApprovalsCount), "Mẫu thiết kế chờ xét duyệt", "Duyệt thiết kế"],
              [String(failedFinalCount), "Đơn sản xuất gửi xưởng thất bại", "Đơn sản xuất"],
              [String(failedWebhookCount), "Sự kiện đồng bộ xưởng cần kiểm tra", "Kết nối xưởng in"],
              [String(g4FailCount), "Vận đơn giao thất bại 3 lần", "Vận chuyển"],
              [String(onHoldLedgerCount), "Khoản hoa hồng chờ giải ngân (7 ngày)", "Tài chính & Đối soát"],
              [
                String(
                  returnRequests.filter(
                    (request) =>
                      request.status === "Mới gửi" ||
                      request.status === "Đang xét duyệt" ||
                      request.refundStatus === "Hoàn tiền lỗi",
                  ).length,
                ),
                "Yêu cầu đổi trả / hoàn tiền lỗi cần xử lý",
                "Đổi trả & hoàn tiền",
              ],
            ].map((x) => (
              <button key={x[1]} onClick={() => setActive(x[2])}>
                <b>{x[0]}</b>
                <span>{x[1]}</span>
                <em>Xử lý →</em>
              </button>
            ))}
          </section>
        </div>
      </>
    );
  };

  return (
    <DashboardShell
      role="admin"
      active={active}
      setActive={setActive}
      pendingApprovalCount={pendingApprovalsCount}
      failedProductionCount={failedFinalCount}
      displayName={authUserName}
    >
      {renderPanelContent()}
    </DashboardShell>
  );
}
