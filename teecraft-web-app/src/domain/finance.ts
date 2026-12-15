export const LEDGER_SETTLEMENT_STATUSES = [
  "ON_HOLD",
  "AVAILABLE",
  "SETTLED",
  "CANCELED",
] as const;

export type LedgerSettlementStatus = (typeof LEDGER_SETTLEMENT_STATUSES)[number];

export type LedgerPartyType = "PLATFORM" | "FACTORY" | "CARRIER" | "DESIGNER" | "CUSTOMER";

export type FaultParty = "FACTORY" | "CARRIER" | "DESIGNER_TEECRAFT" | "CUSTOMER";

export type LedgerEntryType =
  | "ORDER_REVENUE"
  | "FACTORY_COST"
  | "CARRIER_FEE"
  | "GATEWAY_FEE"
  | "DESIGNER_ROYALTY"
  | "PLATFORM_MARGIN"
  | "REFUND_CUSTOMER"
  | "FACTORY_CLAWBACK"
  | "CARRIER_CLAIM"
  | "DESIGNER_CLAWBACK"
  | "RESHIP_FEE"
  | "ORDER_CANCEL_REVERSAL";

export type FinancialLedgerEntry = {
  id: string;
  orderId: string;
  returnRequestId?: string;
  partyType: LedgerPartyType;
  partyLabel: string;
  entryType: LedgerEntryType;
  direction: "CREDIT" | "DEBIT";
  amount: number;
  holdUntil?: string;
  settlementStatus: LedgerSettlementStatus;
  faultParty?: FaultParty;
  note: string;
  createdAt: string;
};

export const DESIGNER_PAYOUT_STATUSES = [
  "Pending",
  "Processing",
  "Paid",
  "RolledOver",
  "Failed",
] as const;

export type DesignerPayoutStatus = (typeof DESIGNER_PAYOUT_STATUSES)[number];

export type DesignerPayout = {
  id: string;
  designerName: string;
  designerHandle: string;
  periodMonth: string;
  grossRoyalty: number;
  clawbackAmount: number;
  netAmount: number;
  minThreshold: number;
  status: DesignerPayoutStatus;
  bankRef?: string;
  paidAt?: string;
  note: string;
};

export const PARTNER_SETTLEMENT_STATUSES = [
  "Draft",
  "Reconciling",
  "Approved",
  "Settled",
] as const;

export type PartnerSettlementStatus = (typeof PARTNER_SETTLEMENT_STATUSES)[number];

export type PartnerSettlement = {
  id: string;
  partnerType: "FACTORY" | "CARRIER";
  partnerCode: string;
  partnerName: string;
  periodStart: string;
  periodEnd: string;
  grossPayable: number;
  debitNoteClawback: number;
  carrierClaimRecovered: number;
  netPayable: number;
  status: PartnerSettlementStatus;
  settledAt?: string;
  note: string;
};

export const SHIPMENT_STATUSES = [
  "Đã tạo vận đơn",
  "Đã lấy hàng",
  "Đang vận chuyển",
  "Giao thành công",
  "Giao thất bại",
] as const;

export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export type ShipmentRecord = {
  id: string;
  apiShipmentId?: string;
  apiOrderId?: string;
  orderId: string;
  customerName: string;
  carrierCode: "GHN" | "GHTK" | "MOCK_3PL";
  carrierName: string;
  trackingNumber: string;
  orderValue: number;
  shippingFee: number;
  insuredValue: number;
  failedAttempts: 0 | 1 | 2 | 3;
  status: ShipmentStatus;
  rtsDaysLeft?: number;
  reshipFee?: number;
  faultParty?: FaultParty;
  lastEventAt: string;
  lastNote: string;
};
