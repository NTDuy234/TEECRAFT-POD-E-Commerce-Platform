export const DESIGN_STATUSES = [
  "Bản nháp",
  "Chờ duyệt",
  "Đang kiểm duyệt",
  "Đang bán",
  "Từ chối",
  "Đã gỡ (SHTT)",
] as const;

export type DesignStatus = (typeof DESIGN_STATUSES)[number];

export type DesignStatusCode =
  | "Draft"
  | "Submitted"
  | "UnderReview"
  | "Published"
  | "Rejected"
  | "TakenDown";

export type ApprovalStatus = "Pending" | "Approved" | "Rejected";

export type ApprovalReasonCode =
  | "IP_VIOLATION"
  | "TRADEMARK_VIOLATION"
  | "LOW_RESOLUTION"
  | "PROHIBITED_CONTENT"
  | "LICENSE_MISSING";

export type DesignVersionSummary = {
  versionNo: number;
  createdAt: string;
  resolution: string;
  dpi: number;
  note: string;
};

export type DesignPlacement = {
  blankProduct: string;
  side: "Mặt trước" | "Mặt sau";
  availableColors: string[];
  offsetX: number;
  offsetY: number;
  scale: number;
  rotationDeg: number;
};

export type DesignItem = {
  id: number;
  apiDesignId?: string;
  apiApprovalId?: string;
  name: string;
  category: string;
  tags?: string[];
  description?: string;
  basePrice?: number;
  date: string;
  status: DesignStatus;
  versionNo?: number;
  versions?: DesignVersionSummary[];
  image: string;
  visible?: boolean;
  sales?: number;
  reason?: string;
  reasonCode?: ApprovalReasonCode;
  takedownEvidenceUrl?: string;
  designer?: string;
  designerEmail?: string;
  tier?: string;
  license?: string;
  proof?: string;
  submitted?: string;
  fileSha256?: string;
  resolution?: string;
  dpi?: number;
  signedUrlToken?: string;
  placement?: DesignPlacement;
};
