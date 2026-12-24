import { useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type {
  DesignerPayout,
  DesignerPayoutStatus,
  FinancialLedgerEntry,
  LedgerEntryType,
  LedgerSettlementStatus,
  PartnerSettlement,
  PartnerSettlementStatus,
} from "../../../domain/finance";
import { formatPrice } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { PaginationBar } from "../../../components/ui/PaginationBar";
import { cleanPartnerName } from "../../../utils/display";
import {
  advancePartnerSettlementApi,
  ApiClientError,
  createPartnerSettlementApi,
  markPayoutPaidApi,
  releaseEscrowT7Api,
  runMonthlyPayoutsApi,
} from "../../../services/api.client";

const LEDGER_STATUS_LABEL: Record<LedgerSettlementStatus, string> = {
  ON_HOLD: "Tạm giữ (7 ngày)",
  AVAILABLE: "Khả dụng chi trả",
  SETTLED: "Đã quyết toán",
  CANCELED: "Đã hủy",
};

const ENTRY_TYPE_LABEL: Record<LedgerEntryType, string> = {
  ORDER_REVENUE: "Doanh thu đơn hàng",
  FACTORY_COST: "Chi phí xưởng in",
  CARRIER_FEE: "Phí vận chuyển",
  GATEWAY_FEE: "Phí cổng thanh toán",
  DESIGNER_ROYALTY: "Hoa hồng thiết kế",
  PLATFORM_MARGIN: "Lợi nhuận sàn",
  REFUND_CUSTOMER: "Hoàn tiền khách",
  FACTORY_CLAWBACK: "Cấn trừ lỗi xưởng",
  CARRIER_CLAIM: "Bồi thường giao vận",
  DESIGNER_CLAWBACK: "Truy thu bản quyền",
  RESHIP_FEE: "Phí gửi lại hàng",
  ORDER_CANCEL_REVERSAL: "Hoàn tác hủy đơn",
};

const PAYOUT_STATUS_LABEL: Record<DesignerPayoutStatus, string> = {
  Pending: "Chờ chi trả",
  Processing: "Đang chuyển",
  Paid: "Đã chuyển khoản",
  RolledOver: "Cộng dồn kỳ sau",
  Failed: "Chuyển lỗi",
};

const SETTLEMENT_STATUS_LABEL: Record<PartnerSettlementStatus, string> = {
  Draft: "Bản nháp",
  Reconciling: "Đang đối soát",
  Approved: "Đã duyệt bảng kê",
  Settled: "Đã quyết toán",
};

function ledgerBadge(st: LedgerSettlementStatus) {
  if (st === "SETTLED") return "packed";
  if (st === "AVAILABLE") return "info";
  if (st === "ON_HOLD") return "warning";
  return "neutral";
}

export function P4FinancePanel({
  ledgerEntries,
  setLedgerEntries,
  payouts,
  setPayouts,
  settlements,
  setSettlements,
  backendOnline = false,
  onRefreshAll,
}: {
  ledgerEntries: FinancialLedgerEntry[];
  setLedgerEntries: Dispatch<SetStateAction<FinancialLedgerEntry[]>>;
  payouts: DesignerPayout[];
  setPayouts: Dispatch<SetStateAction<DesignerPayout[]>>;
  settlements: PartnerSettlement[];
  setSettlements: Dispatch<SetStateAction<PartnerSettlement[]>>;
  backendOnline?: boolean;
  onRefreshAll?: () => Promise<void>;
}) {
  const [subTab, setSubTab] = useState<"Ledger" | "Payouts" | "Settlements">("Ledger");
  const [statusFilter, setStatusFilter] = useState<"Tất cả" | LedgerSettlementStatus>("Tất cả");
  const [ledgerPage, setLedgerPage] = useState(1);
  const [jobMessage, setJobMessage] = useState<string>("");
  const [runningJob, setRunningJob] = useState(false);

  const onHoldEntries = ledgerEntries.filter((e) => e.settlementStatus === "ON_HOLD");
  const onHoldTotal = onHoldEntries.reduce(
    (s, e) => s + (e.direction === "DEBIT" ? -e.amount : e.amount),
    0,
  );
  const onHoldByOrder = new Map<string, { net: number; holdUntil?: string }>();
  for (const e of onHoldEntries) {
    const prev = onHoldByOrder.get(e.orderCode) || { net: 0, holdUntil: undefined };
    prev.net += e.direction === "DEBIT" ? -e.amount : e.amount;
    if (e.holdUntil) prev.holdUntil = e.holdUntil;
    onHoldByOrder.set(e.orderCode, prev);
  }
  const activeOnHoldOrders = Array.from(onHoldByOrder.values()).filter((v) => v.net > 0);
  const nowTs = Date.now();
  const maturedOnHoldCount = activeOnHoldOrders.filter((v) => {
    if (!v.holdUntil) return true;
    const parsed = Date.parse(v.holdUntil);
    return Number.isNaN(parsed) ? true : parsed <= nowTs;
  }).length;
  const availableEntries = ledgerEntries.filter((e) => e.settlementStatus === "AVAILABLE");
  const availableTotal = availableEntries.reduce(
    (s, e) => s + (e.direction === "DEBIT" ? -e.amount : e.amount),
    0,
  );
  const payableDesignerTotal = payouts
    .filter((p) => p.status === "Pending")
    .reduce((s, p) => s + p.netAmount, 0);
  const partnerPayableTotal = settlements.reduce((s, x) => s + x.netPayable, 0);

  const sumByTypes = (types: LedgerEntryType[], subtractDebit = false) =>
    ledgerEntries
      .filter((e) => types.includes(e.entryType))
      .reduce(
        (sum, e) => sum + (subtractDebit && e.direction === "DEBIT" ? -e.amount : e.amount),
        0,
      );

  const orderRevenueTotal = Math.max(0, sumByTypes(["ORDER_REVENUE"]));
  const factoryCostTotal = Math.max(
    0,
    sumByTypes(["FACTORY_COST"]) - sumByTypes(["FACTORY_CLAWBACK"]),
  );
  // Respect DEBIT/CREDIT on DESIGNER_ROYALTY so T+7 escrow release transfers (DEBIT ON_HOLD + CREDIT AVAILABLE) don't double-count.
  const designerRoyaltyTotal = Math.max(
    0,
    sumByTypes(["DESIGNER_ROYALTY"], true) - sumByTypes(["DESIGNER_CLAWBACK"]),
  );
  const carrierAndGatewayTotal = Math.max(0, sumByTypes(["CARRIER_FEE", "GATEWAY_FEE"]));
  // Aggregate platform margin per order so orders with explicit PLATFORM_MARGIN and legacy orders without it both reconcile to 100%.
  const entriesByOrder = new Map<string, FinancialLedgerEntry[]>();
  for (const e of ledgerEntries) {
    const arr = entriesByOrder.get(e.orderCode) || [];
    arr.push(e);
    entriesByOrder.set(e.orderCode, arr);
  }
  const platformMarginTotal = Math.max(
    0,
    Array.from(entriesByOrder.values()).reduce((acc, rows) => {
      const explicit = rows
        .filter((r) => r.entryType === "PLATFORM_MARGIN")
        .reduce((s, r) => s + (r.direction === "DEBIT" ? -r.amount : r.amount), 0);
      if (explicit > 0) return acc + explicit;
      const sumOrder = (types: LedgerEntryType[], subDebit = false) =>
        rows
          .filter((r) => types.includes(r.entryType))
          .reduce((s, r) => s + (subDebit && r.direction === "DEBIT" ? -r.amount : r.amount), 0);
      const rev = sumOrder(["ORDER_REVENUE"]);
      const fac = Math.max(0, sumOrder(["FACTORY_COST"]) - sumOrder(["FACTORY_CLAWBACK"]));
      const roy = Math.max(0, sumOrder(["DESIGNER_ROYALTY"], true) - sumOrder(["DESIGNER_CLAWBACK"]));
      const fee = sumOrder(["CARRIER_FEE", "GATEWAY_FEE"]);
      return acc + Math.max(0, rev - fac - roy - fee);
    }, 0),
  );
  const splitBase =
    orderRevenueTotal > 0
      ? orderRevenueTotal
      : factoryCostTotal + platformMarginTotal + designerRoyaltyTotal + carrierAndGatewayTotal;
  const pct = (val: number, fallback: string) =>
    splitBase > 0 ? `${((val / splitBase) * 100).toFixed(1)}%` : fallback;

  const filteredLedger =
    statusFilter === "Tất cả"
      ? ledgerEntries
      : ledgerEntries.filter((e) => e.settlementStatus === statusFilter);

  const releaseHoldAfter7Days = async () => {
    if (backendOnline) {
      setRunningJob(true);
      try {
        const res = await releaseEscrowT7Api();
        await onRefreshAll?.();
        setJobMessage(
          res.releasedCount > 0
            ? `Đã mở khóa ${res.releasedCount} khoản hoa hồng (${formatPrice(res.totalReleasedAmount)}) đủ hạn T+7 sang Khả dụng chi trả.`
            : "Hiện chưa có khoản hoa hồng ON_HOLD nào đủ hạn T+7 để mở khóa.",
        );
      } catch (err) {
        setJobMessage(err instanceof ApiClientError ? err.message : "Không thể chạy job T+7.");
      } finally {
        setRunningJob(false);
      }
      return;
    }

    if (onHoldEntries.length === 0) {
      setJobMessage("Hiện không có khoản hoa hồng tạm giữ nào đủ hạn 7 ngày để mở khóa.");
      return;
    }
    setLedgerEntries((prev) =>
      prev.map((e) =>
        e.settlementStatus === "ON_HOLD"
          ? {
              ...e,
              settlementStatus: "AVAILABLE",
              note: "Đã qua thời hạn 7 ngày không có khiếu nại — Sẵn sàng chi trả.",
            }
          : e,
      ),
    );
    setJobMessage(`Đã mở khóa ${onHoldEntries.length} khoản hoa hồng đủ hạn 7 ngày sang Sẵn sàng chi trả.`);
  };

  const handleRunMonthlyPayouts = async () => {
    if (!backendOnline) return;
    setRunningJob(true);
    try {
      const res = await runMonthlyPayoutsApi();
      await onRefreshAll?.();
      setJobMessage(
        `Đã chốt kỳ chi trả ${res.periodMonth} (ngưỡng tối thiểu ${formatPrice(res.minThreshold)}): tạo ${res.payouts.length} bảng kê Designer.`,
      );
    } catch (err) {
      setJobMessage(err instanceof ApiClientError ? err.message : "Không thể chạy chi trả kỳ này.");
    } finally {
      setRunningJob(false);
    }
  };

  const handleCreateSettlement = async (partnerType: "FACTORY" | "CARRIER") => {
    if (!backendOnline) return;
    setRunningJob(true);
    try {
      const now = new Date();
      const month = now.toISOString().slice(0, 7);
      const lastDay = String(new Date(now.getUTCFullYear(), now.getUTCMonth() + 1, 0).getDate()).padStart(2, "0");
      await createPartnerSettlementApi({
        partnerType,
        partnerCode: partnerType === "FACTORY" ? "COOLXPRINT" : "MOCK_3PL",
        periodStart: `${month}-01`,
        periodEnd: `${month}-${lastDay}`,
      });
      await onRefreshAll?.();
      setJobMessage(
        `Đã tổng hợp bảng kê đối soát ${partnerType === "FACTORY" ? "Xưởng in Sài Gòn Print" : "Giao vận 3PL"} kỳ ${month}.`,
      );
    } catch (err) {
      setJobMessage(err instanceof ApiClientError ? err.message : "Không thể tạo bảng kê đối soát.");
    } finally {
      setRunningJob(false);
    }
  };

  const markPayoutPaid = async (id: string) => {
    const bankRef = `VCB-${Date.now().toString().slice(-6)}`;
    if (backendOnline) {
      setRunningJob(true);
      try {
        await markPayoutPaidApi(id, bankRef);
        await onRefreshAll?.();
        setJobMessage(`Đã xác nhận chuyển khoản kỳ chi trả (${bankRef}) và lưu vào cơ sở dữ liệu.`);
      } catch (err) {
        setJobMessage(
          err instanceof ApiClientError ? err.message : "Không thể xác nhận chuyển khoản.",
        );
      } finally {
        setRunningJob(false);
      }
      return;
    }
    setPayouts((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              status: "Paid",
              bankRef,
              paidAt: new Date().toLocaleString("vi-VN"),
            }
          : p,
      ),
    );
  };

  const advanceSettlement = async (id: string) => {
    if (backendOnline) {
      setRunningJob(true);
      try {
        const res = await advancePartnerSettlementApi(id);
        await onRefreshAll?.();
        const st = String(res.settlement?.status || "");
        setJobMessage(
          `Đã cập nhật trạng thái bảng kê đối soát sang "${SETTLEMENT_STATUS_LABEL[st as PartnerSettlementStatus] || st}" và lưu DB.`,
        );
      } catch (err) {
        setJobMessage(
          err instanceof ApiClientError ? err.message : "Không thể cập nhật bảng kê đối soát.",
        );
      } finally {
        setRunningJob(false);
      }
      return;
    }
    setSettlements((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        const next =
          s.status === "Draft"
            ? "Reconciling"
            : s.status === "Reconciling"
              ? "Approved"
              : "Settled";
        return {
          ...s,
          status: next,
          settledAt: next === "Settled" ? new Date().toLocaleString("vi-VN") : s.settledAt,
        };
      }),
    );
  };

  return (
    <div className="p3-panel">
      <div className="dash-head admin-page-head">
        <div>
          <p>Kế toán & Đối soát</p>
          <h1>Tài chính, Đối soát 7 ngày &amp; Công nợ Đối tác</h1>
          <span>
            Phân chia dòng tiền (Khách – Xưởng – Giao vận – Nhà thiết kế – Sàn), giữ đối soát 7 ngày và chi trả định kỳ ngày 15.
          </span>
        </div>
        <div className="p3-head-actions">
          <button
            className="primary"
            style={{ margin: 0 }}
            disabled={runningJob}
            onClick={releaseHoldAfter7Days}
          >
            Mở khóa khoản giữ đủ 7 ngày ({maturedOnHoldCount})
          </button>
        </div>
      </div>

      {jobMessage && (
        <div className="p3-signed-bar" style={{ background: "var(--brand-primary-soft)", borderColor: "var(--brand-primary)" }}>
          <span>
            <Icon name="check" size={14} /> {jobMessage}
          </span>
          <button className="outline" onClick={() => setJobMessage("")}>
            Đóng
          </button>
        </div>
      )}

      {/* Shopee Seller Centre My Income 2-Column Overview */}
      <section className="admin-surface tc-shopee-income-overview">
        <div className="tc-shopee-income-head">
          <h2>Tổng quan doanh thu</h2>
          <span>Tạm giữ 7 ngày trước khi chuyển sang sẵn sàng chi trả</span>
        </div>

        <div className="tc-shopee-income-grid">
          <div className="tc-shopee-income-col">
            <div className="tc-shopee-income-subhead">
              <b>Sẽ thanh toán</b>
              <small>Đang tạm giữ (Đối soát 7 ngày)</small>
            </div>
            <div className="tc-shopee-income-main-val">{formatPrice(onHoldTotal)}</div>
            <div className="tc-shopee-income-meta">
              <span>{activeOnHoldOrders.length} khoản đang chờ hết hạn 7 ngày</span>
              <button
                type="button"
                className="tc-shopee-filter-link"
                onClick={() => {
                  setSubTab("Ledger");
                  setStatusFilter("ON_HOLD");
                }}
              >
                Lọc khoản tạm giữ →
              </button>
            </div>
          </div>

          <div className="tc-shopee-income-col">
            <div className="tc-shopee-income-subhead">
              <b>Đã thanh toán &amp; Khả dụng</b>
              <small>Chu kỳ chi trả ngày 15 (từ 200.000đ)</small>
            </div>
            <div className="tc-shopee-income-triple">
              <button
                type="button"
                className={`tc-shopee-mini-stat ${subTab === "Ledger" && statusFilter === "AVAILABLE" ? "active" : ""}`}
                onClick={() => {
                  setSubTab("Ledger");
                  setStatusFilter("AVAILABLE");
                }}
              >
                <span>Sẵn sàng chi trả</span>
                <strong>{formatPrice(availableTotal)}</strong>
                <small>{availableEntries.length} khoản khả dụng</small>
              </button>

              <button
                type="button"
                className={`tc-shopee-mini-stat ${subTab === "Payouts" ? "active" : ""}`}
                onClick={() => setSubTab("Payouts")}
              >
                <span>Chi trả Nhà thiết kế</span>
                <strong>{formatPrice(payableDesignerTotal)}</strong>
                <small>Kỳ 15/12 hàng tháng</small>
              </button>

              <button
                type="button"
                className={`tc-shopee-mini-stat ${subTab === "Settlements" ? "active" : ""}`}
                onClick={() => setSubTab("Settlements")}
              >
                <span>Công nợ Xưởng &amp; 3PL</span>
                <strong>{formatPrice(partnerPayableTotal)}</strong>
                <small>Đã cấn trừ sự cố</small>
              </button>
            </div>
          </div>
        </div>
      </section>

      <section
        className="admin-surface"
        style={{ marginBottom: 18, padding: "18px 20px" }}
        aria-label="Cơ cấu phân bổ doanh thu giữa các bên"
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 12,
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 16 }}>
              Cơ cấu phân bổ doanh thu (Sàn – Xưởng in – Nhà thiết kế – Vận chuyển)
            </h2>
            <small style={{ color: "var(--color-text-secondary)" }}>
              {splitBase > 0
                ? `Tổng doanh thu đã hạch toán từ đơn giao thành công: ${formatPrice(splitBase)}`
                : "Chưa có đơn giao thành công nào hạch toán — hiển thị tỷ lệ chuẩn theo cấu hình hệ thống"}
            </small>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            height: 10,
            borderRadius: 999,
            overflow: "hidden",
            background: "#eef2f6",
            marginBottom: 14,
          }}
        >
          <div
            style={{
              width: splitBase > 0 ? `${(platformMarginTotal / splitBase) * 100}%` : "33%",
              background: "#00B9BD",
            }}
            title={`Sàn TeeCraft: ${pct(platformMarginTotal, "~33%")}`}
          />
          <div
            style={{
              width: splitBase > 0 ? `${(factoryCostTotal / splitBase) * 100}%` : "45%",
              background: "#1E293B",
            }}
            title={`Xưởng in: ${pct(factoryCostTotal, "~45%")}`}
          />
          <div
            style={{
              width: splitBase > 0 ? `${(designerRoyaltyTotal / splitBase) * 100}%` : "15%",
              background: "#6366F1",
            }}
            title={`Nhà thiết kế: ${pct(designerRoyaltyTotal, "15%")}`}
          />
          <div
            style={{
              width: splitBase > 0 ? `${(carrierAndGatewayTotal / splitBase) * 100}%` : "7%",
              background: "#F59E0B",
            }}
            title={`Vận chuyển & Cổng TT: ${pct(carrierAndGatewayTotal, "~7%")}`}
          />
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
            gap: 12,
          }}
        >
          <div
            style={{
              padding: "12px 14px",
              borderRadius: 8,
              border: "1px solid var(--color-border)",
              background: "#f0fdfa",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
              <span style={{ fontWeight: 600, color: "#0f766e" }}>● Sàn TeeCraft (Lợi nhuận)</span>
              <strong>{pct(platformMarginTotal, "~33%")}</strong>
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
              {formatPrice(platformMarginTotal)}
            </div>
            <small style={{ color: "var(--color-text-secondary)" }}>
              Biên lợi nhuận ròng sau giá vốn &amp; phí
            </small>
          </div>

          <div
            style={{
              padding: "12px 14px",
              borderRadius: 8,
              border: "1px solid var(--color-border)",
              background: "#f8fafc",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
              <span style={{ fontWeight: 600, color: "#1e293b" }}>● Xưởng in đối tác</span>
              <strong>{pct(factoryCostTotal, "~45%")}</strong>
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
              {formatPrice(factoryCostTotal)}
            </div>
            <small style={{ color: "var(--color-text-secondary)" }}>
              Giá vốn phôi áo &amp; gia công in ấn
            </small>
          </div>

          <div
            style={{
              padding: "12px 14px",
              borderRadius: 8,
              border: "1px solid var(--color-border)",
              background: "#eef2ff",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
              <span style={{ fontWeight: 600, color: "#4338ca" }}>● Nhà thiết kế</span>
              <strong>{pct(designerRoyaltyTotal, "15%")}</strong>
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
              {formatPrice(designerRoyaltyTotal)}
            </div>
            <small style={{ color: "var(--color-text-secondary)" }}>
              15% giá áo (giữ đối soát T+7)
            </small>
          </div>

          <div
            style={{
              padding: "12px 14px",
              borderRadius: 8,
              border: "1px solid var(--color-border)",
              background: "#fffbeb",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
              <span style={{ fontWeight: 600, color: "#b45309" }}>● Vận chuyển &amp; Cổng TT</span>
              <strong>{pct(carrierAndGatewayTotal, "~7%")}</strong>
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
              {formatPrice(carrierAndGatewayTotal)}
            </div>
            <small style={{ color: "var(--color-text-secondary)" }}>
              Phí 3PL &amp; 1,5% cổng thanh toán
            </small>
          </div>
        </div>
      </section>

      <div className="tc-shopee-tabs" style={{ marginBottom: "18px" }}>
        <button
          type="button"
          className={subTab === "Ledger" ? "active" : ""}
          onClick={() => setSubTab("Ledger")}
        >
          <span>Chi tiết sổ cái</span>
          <em className="tc-tab-count">{ledgerEntries.length}</em>
        </button>
        <button
          type="button"
          className={subTab === "Payouts" ? "active" : ""}
          onClick={() => setSubTab("Payouts")}
        >
          <span>Chi trả Nhà thiết kế</span>
          <em className="tc-tab-count">{payouts.length}</em>
        </button>
        <button
          type="button"
          className={subTab === "Settlements" ? "active" : ""}
          onClick={() => setSubTab("Settlements")}
        >
          <span>Đối soát Xưởng &amp; Giao vận</span>
          <em className="tc-tab-count">{settlements.length}</em>
        </button>
      </div>

      {subTab === "Ledger" && (
        <section className="admin-surface admin-data-section" style={{ margin: 0 }}>
          <div className="admin-section-head">
            <div>
              <p>Nhật ký hạch toán minh bạch</p>
              <h2>{filteredLedger.length} bút toán</h2>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                className={statusFilter === "Tất cả" ? "primary" : "outline"}
                style={{ margin: 0, padding: "6px 12px", fontSize: 12 }}
                onClick={() => {
                  setStatusFilter("Tất cả");
                  setLedgerPage(1);
                }}
              >
                Tất cả
              </button>
              {(["ON_HOLD", "AVAILABLE", "SETTLED", "CANCELED"] as const).map((st) => (
                <button
                  key={st}
                  className={statusFilter === st ? "primary" : "outline"}
                  style={{ margin: 0, padding: "6px 12px", fontSize: 12 }}
                  onClick={() => {
                    setStatusFilter(st);
                    setLedgerPage(1);
                  }}
                >
                  {LEDGER_STATUS_LABEL[st]}
                </button>
              ))}
            </div>
          </div>
          <div className="admin-table-wrap">
            <div
              className="admin-order-row admin-table-head"
              style={{ gridTemplateColumns: "120px 1.2fr 150px 115px 135px 1.4fr" }}
            >
              <span>Đơn hàng</span>
              <span>Đối tượng</span>
              <span>Khoản mục</span>
              <span>Số tiền</span>
              <span>Trạng thái</span>
              <span>Diễn giải</span>
            </div>
            {filteredLedger.slice((ledgerPage - 1) * 10, ledgerPage * 10).map((e) => (
              <div
                key={e.id}
                className="admin-order-row"
                style={{ gridTemplateColumns: "120px 1.2fr 150px 115px 135px 1.4fr" }}
              >
                <b>{e.orderId}</b>
                <b>{cleanPartnerName(e.partyLabel)}</b>
                <span>{ENTRY_TYPE_LABEL[e.entryType]}</span>
                <b style={{ color: e.direction === "DEBIT" ? "var(--color-danger)" : "var(--color-success)" }}>
                  {e.direction === "DEBIT" ? "−" : "+"}{formatPrice(e.amount)}
                </b>
                <i className={`p3-badge ${ledgerBadge(e.settlementStatus)}`}>
                  {LEDGER_STATUS_LABEL[e.settlementStatus]}
                </i>
                <span style={{ fontSize: 12 }}>
                  {cleanPartnerName(e.note || "")
                    .replace(/Hoa hồng (?:Designer|thiết kế) giữ Escrow T\+7(?:\s*ngày)?/gi, "Hoa hồng thiết kế (15%) - Chờ đối soát 7 ngày")
                    .replace(/Escrow T\+7(?:\s*ngày)?/gi, "Chờ đối soát 7 ngày")}
                  {e.holdUntil && (
                    <small style={{ display: "block", color: "var(--color-warning)" }}>
                      Giữ đến: {e.holdUntil}
                    </small>
                  )}
                </span>
              </div>
            ))}
          </div>
          <PaginationBar
            page={ledgerPage}
            totalItems={filteredLedger.length}
            pageSize={10}
            onPageChange={setLedgerPage}
            itemLabel="bút toán"
          />
        </section>
      )}

      {subTab === "Payouts" && (
        <section className="admin-surface admin-data-section" style={{ margin: 0 }}>
          <div className="admin-section-head">
            <div>
              <p>Chu kỳ ngày 15 hàng tháng</p>
              <h2>Bảng chi trả hoa hồng (Tối thiểu 200.000đ)</h2>
            </div>
            {backendOnline && (
              <button
                className="primary"
                style={{ margin: 0 }}
                disabled={runningJob}
                onClick={handleRunMonthlyPayouts}
              >
                Chốt &amp; Chi trả kỳ này
              </button>
            )}
          </div>
          <div className="admin-table-wrap">
            <div
              className="admin-order-row admin-table-head"
              style={{ gridTemplateColumns: "1.3fr 100px 120px 120px 120px 135px 160px" }}
            >
              <span>Nhà thiết kế</span>
              <span>Kỳ tháng</span>
              <span>Hoa hồng</span>
              <span>Truy thu</span>
              <span>Thực nhận</span>
              <span>Trạng thái</span>
              <span>Thao tác</span>
            </div>
            {payouts.map((p) => (
              <div
                key={p.id}
                className="admin-order-row"
                style={{ gridTemplateColumns: "1.3fr 100px 120px 120px 120px 135px 160px" }}
              >
                <span>
                  <b>{p.designerName}</b>
                  <small style={{ display: "block", color: "var(--color-text-secondary)" }}>{p.note}</small>
                </span>
                <span>{p.periodMonth}</span>
                <span>{formatPrice(p.grossRoyalty)}</span>
                <span style={{ color: p.clawbackAmount > 0 ? "var(--color-danger)" : undefined }}>
                  {p.clawbackAmount > 0 ? `−${formatPrice(p.clawbackAmount)}` : "0 ₫"}
                </span>
                <b>{formatPrice(p.netAmount)}</b>
                <i className={`p3-badge ${p.status === "Paid" ? "packed" : p.status === "RolledOver" ? "warning" : "info"}`}>
                  {PAYOUT_STATUS_LABEL[p.status]}
                </i>
                <span>
                  {p.status === "Pending" ? (
                    <button
                      className="primary"
                      style={{ margin: 0, padding: "7px 12px", fontSize: 12 }}
                      disabled={runningJob}
                      onClick={() => void markPayoutPaid(p.id)}
                    >
                      Xác nhận chuyển khoản
                    </button>
                  ) : (
                    <small className="p3-mono">{p.bankRef || "Chuyển kỳ sau"}</small>
                  )}
                </span>
              </div>
            ))}
          </div>
          <PaginationBar
            page={ledgerPage}
            totalItems={filteredLedger.length}
            pageSize={10}
            onPageChange={setLedgerPage}
            itemLabel="bút toán"
          />
        </section>
      )}

      {subTab === "Settlements" && (
        <section className="admin-surface admin-data-section" style={{ margin: 0 }}>
          <div className="admin-section-head">
            <div>
              <p>Đối soát định kỳ đối tác</p>
              <h2>Công nợ Xưởng in & Đơn vị giao vận</h2>
            </div>
            {backendOnline && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  className="outline"
                  disabled={runningJob}
                  onClick={() => handleCreateSettlement("FACTORY")}
                >
                  + Đối soát Xưởng in
                </button>
                <button
                  className="outline"
                  disabled={runningJob}
                  onClick={() => handleCreateSettlement("CARRIER")}
                >
                  + Đối soát Giao vận 3PL
                </button>
              </div>
            )}
          </div>
          <div className="admin-table-wrap">
            <div
              className="admin-order-row admin-table-head"
              style={{ gridTemplateColumns: "1.3fr 145px 120px 135px 125px 135px 150px" }}
            >
              <span>Đối tác</span>
              <span>Kỳ đối soát</span>
              <span>Phát sinh</span>
              <span>Cấn trừ / Bồi thường</span>
              <span>Thực trả ròng</span>
              <span>Trạng thái</span>
              <span>Thao tác</span>
            </div>
            {settlements.map((s) => {
              const formatShortDate = (raw?: string | null) => {
                if (!raw) return "—";
                if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) {
                  const d = new Date(raw);
                  return Number.isNaN(d.getTime()) ? raw : d.toLocaleDateString("vi-VN");
                }
                return raw;
              };
              const displayPartner =
                s.partnerName === "COOLXPRINT"
                  ? "Xưởng in Sài Gòn Print"
                  : cleanPartnerName(s.partnerName);
              return (
                <div
                  key={s.id}
                  className="admin-order-row"
                  style={{ gridTemplateColumns: "1.3fr 145px 120px 135px 125px 135px 150px" }}
                >
                  <span>
                    <b>{displayPartner}</b>
                    <small style={{ display: "block", color: "var(--color-text-secondary)" }}>{s.note}</small>
                  </span>
                  <span>
                    {formatShortDate(s.periodStart)} – {formatShortDate(s.periodEnd)}
                  </span>
                  <span>{formatPrice(s.grossPayable)}</span>
                  <span style={{ color: "var(--color-danger)" }}>
                    −{formatPrice(s.debitNoteClawback + s.carrierClaimRecovered)}
                  </span>
                  <b>{formatPrice(s.netPayable)}</b>
                  <i className={`p3-badge ${s.status === "Settled" ? "packed" : s.status === "Approved" ? "info" : "warning"}`}>
                    {SETTLEMENT_STATUS_LABEL[s.status]}
                  </i>
                  <span>
                    {s.status !== "Settled" ? (
                      <button
                        className="outline"
                        disabled={runningJob}
                        onClick={() => void advanceSettlement(s.id)}
                      >
                        {s.status === "Reconciling" ? "Duyệt bảng kê" : "Chốt quyết toán"}
                      </button>
                    ) : (
                      <small>{formatShortDate(s.settledAt)}</small>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
