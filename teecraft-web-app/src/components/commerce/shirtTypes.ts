export type GarmentCategory = "Áo thun" | "Phôi nặng" | "Áo khoác";

export type GarmentSilhouette =
  | "crew-tee"
  | "oversize-tee"
  | "long-sleeve"
  | "heavy-boxy"
  | "hoodie"
  | "sweatshirt"
  | "zip-hoodie"
  | "bomber"
  | "coach";

export type FitGender = "Unisex" | "Nam" | "Nữ";

export type FabricLineId =
  | "compact-250"
  | "basic-180"
  | "heavy-320"
  | "fleece-400"
  | "twill-tech"
  | "wash-acid";

export type FabricLineMeta = {
  id: FabricLineId;
  label: string;
  weightLabel: string;
  retailDelta: number;
  bumpType: "knit" | "fleece" | "twill";
  roughness: number;
  sheen: number;
  clearcoat: number;
  washEffect: boolean;
  description: string;
};

export type GarmentSpec = {
  id: GarmentSilhouette;
  category: GarmentCategory;
  label: string;
  shortNote: string;
  defaultFabric: FabricLineId;
  retailDelta: number;
  hasHood: boolean;
  hasZipper: boolean;
  hasSnaps: boolean;
  hasFrontPockets: boolean;
  hasKangarooPocket: boolean;
  hasRibbedHem: boolean;
  isOpenFront: boolean;
  materialSpecs: string[];
};

export const FABRIC_LINES: Record<FabricLineId, FabricLineMeta> = {
  "compact-250": {
    id: "compact-250",
    label: "Cotton Compact 250gsm",
    weightLabel: "250gsm",
    retailDelta: 0,
    bumpType: "knit",
    roughness: 0.84,
    sheen: 0.45,
    clearcoat: 0,
    washEffect: false,
    description: "100% Cotton chải kỹ hai chiều, bề mặt láng mịn lì, đứng phom.",
  },
  "basic-180": {
    id: "basic-180",
    label: "Áo thun Basic Thoáng Mát 190gsm",
    weightLabel: "190gsm",
    retailDelta: 0,
    bumpType: "knit",
    roughness: 0.88,
    sheen: 0.35,
    clearcoat: 0,
    washEffect: false,
    description: "Cotton 2C mỏng nhẹ thoáng khí, rủ tự nhiên phù hợp mặc hằng ngày.",
  },
  "heavy-320": {
    id: "heavy-320",
    label: "Heavyweight Boxy Dày 320gsm",
    weightLabel: "320gsm",
    retailDelta: 20000,
    bumpType: "knit",
    roughness: 0.9,
    sheen: 0.42,
    clearcoat: 0,
    washEffect: false,
    description: "Sợi cotton dệt đôi siêu dày dặn, cấu trúc phom vuông streetwear chuẩn.",
  },
  "fleece-400": {
    id: "fleece-400",
    label: "Nỉ Chân Cua / Nỉ Bông 400gsm",
    weightLabel: "400gsm",
    retailDelta: 30000,
    bumpType: "fleece",
    roughness: 0.92,
    sheen: 0.8,
    clearcoat: 0,
    washEffect: false,
    description: "Nỉ cotton 400gsm êm ấm, mặt trong chải lông mịn, bo gân dày ôm tay.",
  },
  "twill-tech": {
    id: "twill-tech",
    label: "Vải Dù Twill Kháng Nước",
    weightLabel: "Twill Poly-Nylon",
    retailDelta: 40000,
    bumpType: "twill",
    roughness: 0.62,
    sheen: 0.22,
    clearcoat: 0.04,
    washEffect: false,
    description: "Dệt chéo Twill đứng phom, cản gió nhẹ, ánh mờ satin sang trọng.",
  },
  "wash-acid": {
    id: "wash-acid",
    label: "Wash Acid Vintage Cổ điển",
    weightLabel: "280gsm Washed",
    retailDelta: 25000,
    bumpType: "knit",
    roughness: 0.93,
    sheen: 0.48,
    clearcoat: 0,
    washEffect: true,
    description: "Giặt enzyme wash hiệu ứng loang màu cổ điển độc bản trên từng chiếc áo.",
  },
};

export const GARMENT_CATALOG: GarmentSpec[] = [
  {
    id: "crew-tee",
    category: "Áo thun",
    label: "Áo thun Cổ tròn",
    shortNote: "Phom chuẩn - Cổ bo",
    defaultFabric: "compact-250",
    retailDelta: 0,
    hasHood: false,
    hasZipper: false,
    hasSnaps: false,
    hasFrontPockets: false,
    hasKangarooPocket: false,
    hasRibbedHem: false,
    isOpenFront: false,
    materialSpecs: [
      "100% Cotton compact 250gsm chải kỹ, không xù lông, giữ cổ tròn bền phom.",
      "Đường may kẹp vai chắc chắn, gấu áo may 2 kim chuẩn xuất khẩu.",
      "In DTG trực tiếp thấm sợi mực bền màu, không bong tróc sau nhiều lần giặt.",
    ],
  },
  {
    id: "oversize-tee",
    category: "Áo thun",
    label: "Áo thun Raglan Tay lỡ",
    shortNote: "Tay lỡ 3/4 - Phối màu",
    defaultFabric: "heavy-320",
    retailDelta: 10000,
    hasHood: false,
    hasZipper: false,
    hasSnaps: false,
    hasFrontPockets: false,
    hasKangarooPocket: false,
    hasRibbedHem: false,
    isOpenFront: false,
    materialSpecs: [
      "Phom Boxy Drop-Shoulder vai trễ rộng rãi, ống tay lỡ che khuyết điểm tốt.",
      "Bo cổ dày 2.5cm cứng cáp ôm cổ, phối vải dày đứng dáng đường phố.",
      "Vùng in khổ lớn A3 sắc nét trên ngực hoặc lưng áo.",
    ],
  },
  {
    id: "long-sleeve",
    category: "Áo thun",
    label: "Áo thun Tay dài",
    shortNote: "Tay dài bo gấu",
    defaultFabric: "compact-250",
    retailDelta: 35000,
    hasHood: false,
    hasZipper: false,
    hasSnaps: false,
    hasFrontPockets: false,
    hasKangarooPocket: false,
    hasRibbedHem: false,
    isOpenFront: false,
    materialSpecs: [
      "Tay áo dài thuôn nhẹ kết hợp bo rib cổ tay co giãn ôm gọn.",
      "Chất vải Cotton compact 250gsm thoáng khí, phù hợp mặc thu đông & chống nắng.",
      "Phom Unisex / Nam / Nữ tinh chỉnh riêng độ xuôi vai và eo.",
    ],
  },
  {
    id: "heavy-boxy",
    category: "Áo thun",
    label: "Áo thun Heavyweight",
    shortNote: "Dày 320gsm - Phom đứng",
    defaultFabric: "heavy-320",
    retailDelta: 30000,
    hasHood: false,
    hasZipper: false,
    hasSnaps: false,
    hasFrontPockets: false,
    hasKangarooPocket: false,
    hasRibbedHem: false,
    isOpenFront: false,
    materialSpecs: [
      "Phôi Cotton Heavyweight 320gsm đầm tay, chống nhăn và giữ khối phom cực tốt.",
      "Cổ bo bản lớn cứng cáp tạo điểm nhấn cao cấp cho áo thun.",
      "Hợp cả phong cách wash acid vintage hoặc in màu nguyên bản.",
    ],
  },
];

export const GARMENT_CATEGORIES: GarmentCategory[] = ["Áo thun"];

export const FIT_GENDERS: FitGender[] = ["Unisex", "Nam", "Nữ"];

export const ALL_FABRIC_OPTIONS: FabricLineMeta[] = Object.values(FABRIC_LINES).filter(
  (f) => f.id !== "fleece-400" && f.id !== "twill-tech",
);

export const SIZE_PRICE_DELTAS: Record<string, number> = {
  S: 0,
  M: 0,
  L: 0,
  XL: 0,
  "2XL": 0,
  "3XL": 0,
};

export function getGarmentSpec(id: GarmentSilhouette): GarmentSpec {
  return GARMENT_CATALOG.find((g) => g.id === id) || GARMENT_CATALOG[0];
}

export function computeGarmentUnitPrice(
  basePrice: number,
  garment: GarmentSilhouette,
  fabricId: FabricLineId,
  size: string,
): number {
  const gDelta = getGarmentSpec(garment).retailDelta;
  const fDelta = FABRIC_LINES[fabricId]?.retailDelta ?? 0;
  const sDelta = SIZE_PRICE_DELTAS[size] ?? 0;
  return basePrice + gDelta + fDelta + sDelta;
}
