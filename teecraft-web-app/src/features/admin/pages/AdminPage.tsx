import { useState } from "react";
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
import { DashboardShell } from "../../../components/layout/DashboardShell";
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
}) {
  const [active, setActive] = useState("Tổng quan");
  const [orderDetail, setOrderDetail] = useState<string | null>(null);
  const [orderQuery, setOrderQuery] = useState("");
  const [orderStatus, setOrderStatus] = useState("Tất cả trạng thái");
  const [reconcilePoId, setReconcilePoId] = useState<string | null>(null);
  const [shipmentRecords, setShipmentRecords] = useState(initialShipments);
  const [ledgerEntries, setLedgerEntries] = useState(initialLedgerEntries);
  const [designerPayouts, setDesignerPayouts] = useState(initialDesignerPayouts);
  const [partnerSettlements, setPartnerSettlements] = useState(initialPartnerSettlements);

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

  const createProductionOrder = (order: StoreOrder) => {
    if (!productionOrders.some((record) => record.orderId === order.id)) {
      const defaultPartner = partners.find((p) => p.active) || partners[0];
      const newPo = createProductionOrderFromStoreOrder(order, productionOrders, defaultPartner);
      setProductionOrders((current) => [newPo, ...current]);
    }
    setOrders((current) =>
      current.map((item) => (item.id === order.id ? { ...item, status: "Chờ sản xuất" } : item)),
    );
  };

  const openReconcileModal = (poId: string) => {
    setReconcilePoId(poId);
    setActive("Kết nối xưởng in");
  };

  if (active === "Duyệt thiết kế") {
    return (
      <DashboardShell
        role="admin"
        active={active}
        setActive={setActive}
        pendingApprovalCount={pendingApprovalsCount}
        failedProductionCount={failedFinalCount}
      >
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
        />
      </DashboardShell>
    );
  }

  if (active === "Đơn hàng") {
    return (
      <DashboardShell
        role="admin"
        active={active}
        setActive={setActive}
        pendingApprovalCount={pendingApprovalsCount}
        failedProductionCount={failedFinalCount}
      >
        {pageHeader(
          "Quản lý đơn hàng",
          "Theo dõi thanh toán, sản phẩm và chuyển đơn hợp lệ sang bộ phận sản xuất.",
        )}
        <section className="admin-surface admin-data-section">
          <div className="tc-shopee-tabs" style={{ marginBottom: "16px" }}>
            {[
              "Tất cả trạng thái",
              "Chờ xử lý",
              "Chờ sản xuất",
              "Đang sản xuất",
              "Đã đóng gói",
              "Đang vận chuyển",
              "Giao thành công",
              "Đã hủy",
            ].map((statusTab) => {
              const tabCount =
                statusTab === "Tất cả trạng thái"
                  ? orders.length
                  : orders.filter((o) => o.status === statusTab).length;
              return (
                <button
                  key={statusTab}
                  type="button"
                  className={orderStatus === statusTab ? "active" : ""}
                  onClick={() => setOrderStatus(statusTab)}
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
                onChange={(event) => setOrderQuery(event.target.value)}
                placeholder="Tìm mã đơn hoặc khách hàng..."
              />
            </label>
            <select value={orderStatus} onChange={(event) => setOrderStatus(event.target.value)}>
              <option>Tất cả trạng thái</option>
              <option>Chờ xử lý</option>
              <option>Chờ sản xuất</option>
              <option>Đang sản xuất</option>
              <option>Đã đóng gói</option>
              <option>Đang vận chuyển</option>
              <option>Giao thành công</option>
              <option>Đã hủy</option>
            </select>
          </div>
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
            {filteredOrders.map((order) => (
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
                    order.payment === "Đã thanh toán"
                      ? "status-ok"
                      : order.payment === "COD"
                        ? "status-warn"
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
                        {order.phone} · {order.email}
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
                        <span className="admin-order-line" key={line.productId}>
                          <b>{line.name}</b>
                          <small>
                            {line.color} / {line.size} · SL {line.quantity} ·{" "}
                            {formatPrice(line.unitPrice * line.quantity)}
                          </small>
                        </span>
                      ))}
                    </div>
                    <div>
                      <span>Tổng thanh toán</span>
                      <b>{formatPrice(order.total)}</b>
                      <small>
                        {order.status} · {order.date}
                      </small>
                      {["Chờ xử lý", "Chờ xác nhận"].includes(order.status) && (
                        <span className="order-production-actions">
                          <button
                            className="approve-button production-create"
                            onClick={() => {
                              createProductionOrder(order);
                              setActive("Đơn sản xuất");
                            }}
                          >
                            Tạo đơn sản xuất
                          </button>
                          <button
                            className="reject-button"
                            onClick={() =>
                              setOrders((current) =>
                                current.map((item) =>
                                  item.id === order.id ? { ...item, status: "Đã hủy" } : item,
                                ),
                              )
                            }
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
        </section>
      </DashboardShell>
    );
  }

  if (active === "Đơn sản xuất") {
    return (
      <DashboardShell
        role="admin"
        active={active}
        setActive={setActive}
        pendingApprovalCount={pendingApprovalsCount}
        failedProductionCount={failedFinalCount}
      >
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
        />
      </DashboardShell>
    );
  }

  if (active === "Kết nối xưởng in") {
    return (
      <DashboardShell
        role="admin"
        active={active}
        setActive={setActive}
        pendingApprovalCount={pendingApprovalsCount}
        failedProductionCount={failedFinalCount}
      >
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
        />
      </DashboardShell>
    );
  }

  if (active === "Danh mục & Biến thể") {
    return (
      <DashboardShell
        role="admin"
        active={active}
        setActive={setActive}
        pendingApprovalCount={pendingApprovalsCount}
        failedProductionCount={failedFinalCount}
      >
        <P3CatalogSeedPanel />
      </DashboardShell>
    );
  }

  if (active === "Vận chuyển") {
    return (
      <DashboardShell
        role="admin"
        active={active}
        setActive={setActive}
        pendingApprovalCount={pendingApprovalsCount}
        failedProductionCount={failedFinalCount}
      >
        <P4ShipmentsPanel shipments={shipmentRecords} setShipments={setShipmentRecords} />
      </DashboardShell>
    );
  }

  if (active === "Đổi trả & hoàn tiền") {
    return (
      <DashboardShell
        role="admin"
        active={active}
        setActive={setActive}
        pendingApprovalCount={pendingApprovalsCount}
        failedProductionCount={failedFinalCount}
      >
        <P4ReturnsPanel returnRequests={returnRequests} setReturnRequests={setReturnRequests} />
      </DashboardShell>
    );
  }

  if (active === "Tài chính & Đối soát") {
    return (
      <DashboardShell
        role="admin"
        active={active}
        setActive={setActive}
        pendingApprovalCount={pendingApprovalsCount}
        failedProductionCount={failedFinalCount}
      >
        <P4FinancePanel
          ledgerEntries={ledgerEntries}
          setLedgerEntries={setLedgerEntries}
          payouts={designerPayouts}
          setPayouts={setDesignerPayouts}
          settlements={partnerSettlements}
          setSettlements={setPartnerSettlements}
        />
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      role="admin"
      active={active}
      setActive={setActive}
      pendingApprovalCount={pendingApprovalsCount}
      failedProductionCount={failedFinalCount}
    >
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
          ["Doanh thu tháng", "486,2 tr ₫", "+8,2% so với kỳ trước"],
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
    </DashboardShell>
  );
}
