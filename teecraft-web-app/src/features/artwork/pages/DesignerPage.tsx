import { Suspense, lazy, useEffect, useRef, useState } from "react";
import type { ChangeEvent, Dispatch, SetStateAction } from "react";
import { DESIGN_STATUSES, type DesignItem, type DesignStatus } from "../../../domain/design";
import { designStatusClass } from "../../../domain/status";
import { COLOR_SWATCHES, formatPrice, photos } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { Modal } from "../../../components/ui/Modal";
import { PaginationBar } from "../../../components/ui/PaginationBar";
import { DashboardShell } from "../../../components/layout/DashboardShell";
import { MockupCanvas } from "../../../components/commerce/MockupCanvas";
import {
  getGarmentSpec,
  type FabricLineId,
  type GarmentSilhouette,
} from "../../../components/commerce/shirtTypes";
import { humanizeStatusOrEnum, shortFileName, shortId } from "../../../utils/display";

function resolveGarmentFromBlankName(name: string): {
  garment: GarmentSilhouette;
  fabricId: FabricLineId;
} {
  let garment: GarmentSilhouette = "crew-tee";
  if (/tay dài|long/i.test(name)) garment = "long-sleeve";
  else if (/heavyweight|320gsm|dày/i.test(name)) garment = "heavy-boxy";
  else if (/form rộng|boxy|oversize|raglan/i.test(name)) garment = "oversize-tee";
  else if (/zip/i.test(name)) garment = "zip-hoodie";
  else if (/hoodie/i.test(name)) garment = "hoodie";
  else if (/sweatshirt/i.test(name)) garment = "sweatshirt";
  else if (/bomber/i.test(name)) garment = "bomber";
  else if (/coach/i.test(name)) garment = "coach";
  return { garment, fabricId: getGarmentSpec(garment).defaultFabric };
}

const isTShirtBlank = (name: string) =>
  !/hoodie|sweatshirt|áo khoác|bomber|coach|zip/i.test(name);

const Shirt3DViewer = lazy(() =>
  import("../../../components/commerce/Shirt3DViewer").then((m) => ({ default: m.Shirt3DViewer })),
);
import {
  type ApiDesignerEarnings,
  type ApiDesignerMeta,
  ApiClientError,
  fetchDesignerDesignsApi,
  fetchDesignerEarningsApi,
  fetchDesignerMetaApi,
  deleteDesignerDesignApi,
  fetchDesignerSignedUrlApi,
  saveDesignerMockupApi,
  submitDesignerDesignApi,
  uploadDesignerArtworkApi,
} from "../../../services/api.client";
import { getDesignsForOwner } from "../../../services/design.service";
import { mapApiDesignToUi } from "../../../services/staff.adapter";

type FileSimPreset = "valid" | "low_dpi" | "bad_format" | "duplicate";

const FILE_PRESETS: Record<
  FileSimPreset,
  {
    fileName: string;
    formatLabel: string;
    sizeLabel: string;
    dimLabel: string;
    dpiLabel: string;
    dupLabel: string;
    formatOk: boolean;
    sizeOk: boolean;
    dimOk: boolean;
    dpiOk: boolean;
    dupOk: boolean;
    summaryError?: string;
  }
> = {
  valid: {
    fileName: "artwork-sai-gon-v2.png",
    formatLabel: "PNG nền trong suốt",
    sizeLabel: "12,4 MB (≤ 20 MB)",
    dimLabel: "4800 × 5600 px (≥ 2400×2400)",
    dpiLabel: "300 DPI (≥ 300 DPI)",
    dupLabel: "Không trùng lặp tệp gốc",
    formatOk: true,
    sizeOk: true,
    dimOk: true,
    dpiOk: true,
    dupOk: true,
  },
  low_dpi: {
    fileName: "nhip-dieu-lowres.png",
    formatLabel: "PNG nền trong suốt",
    sizeLabel: "4,8 MB (≤ 20 MB)",
    dimLabel: "1800 × 2100 px (< 2400×2400)",
    dpiLabel: "150 DPI (< 300 DPI)",
    dupLabel: "Không trùng lặp tệp gốc",
    formatOk: true,
    sizeOk: true,
    dimOk: false,
    dpiOk: false,
    dupOk: true,
    summaryError:
      "Chất lượng in chưa đạt chuẩn (tối thiểu 2400×2400 px và 300 DPI). Vui lòng xuất lại tệp nét hơn.",
  },
  bad_format: {
    fileName: "poster-raw-24mb.jpg",
    formatLabel: "JPG (Không hỗ trợ nền trong)",
    sizeLabel: "24,5 MB (> 20 MB)",
    dimLabel: "3600 × 4200 px",
    dpiLabel: "300 DPI",
    dupLabel: "Chưa kiểm tra",
    formatOk: false,
    sizeOk: false,
    dimOk: true,
    dpiOk: true,
    dupOk: false,
    summaryError:
      "Định dạng không hợp lệ (chỉ hỗ trợ PNG nền trong suốt hoặc SVG) và dung lượng vượt quá 20 MB.",
  },
  duplicate: {
    fileName: "saigon-after-dark-copy.png",
    formatLabel: "PNG nền trong suốt",
    sizeLabel: "11,2 MB (≤ 20 MB)",
    dimLabel: "4800 × 5600 px",
    dpiLabel: "300 DPI",
    dupLabel: "Trùng mã nhận diện tệp đã có",
    formatOk: true,
    sizeOk: true,
    dimOk: true,
    dpiOk: true,
    dupOk: false,
    summaryError: "Tệp thiết kế đã tồn tại trên hệ thống. Vui lòng tải tác phẩm mới khác.",
  },
};

const FALLBACK_BLANKS = [
  { id: "blk-1", name: "Áo thun Cotton Dày Heavyweight (250gsm)" },
  { id: "blk-2", name: "Áo thun Cổ tròn Classic (220gsm)" },
  { id: "blk-3", name: "Áo thun Form rộng Boxy Fit" },
];

export function Designer({
  items,
  setItems,
  demoMode = false,
  backendOnline = false,
  authUserName,
  onOpenArtistShop,
}: {
  items: DesignItem[];
  setItems: Dispatch<SetStateAction<DesignItem[]>>;
  demoMode?: boolean;
  backendOnline?: boolean;
  authUserName?: string;
  onOpenArtistShop?: (artistName: string) => void;
}) {
  const displayDesignStatus = (st: DesignStatus): string =>
    st === "Đã gỡ (SHTT)" ? "Đã gỡ (Bản quyền)" : st;
  const [active, setActive] = useState("Tổng quan");
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [filePreset, setFilePreset] = useState<FileSimPreset>("valid");
  const [fileUploaded, setFileUploaded] = useState(false);

  // Live API states
  const [meta, setMeta] = useState<ApiDesignerMeta | null>(null);
  const [liveDesigns, setLiveDesigns] = useState<DesignItem[] | null>(null);
  const [earnings, setEarnings] = useState<ApiDesignerEarnings | null>(null);
  const [selectedRealFile, setSelectedRealFile] = useState<File | null>(null);
  const [realPreviewSrc, setRealPreviewSrc] = useState<string | null>(null);
  const [uploadedApiDesignId, setUploadedApiDesignId] = useState<string | null>(null);
  const [uploadedFileStats, setUploadedFileStats] = useState<{
    fileName: string;
    sizeMb: string;
    format: string;
    widthPx: number;
    heightPx: number;
    dpi: number;
    signedPreviewUrl: string;
  } | null>(null);
  const [uploadApiError, setUploadApiError] = useState("");
  const [uploadApiErrorCode, setUploadApiErrorCode] = useState("");
  const lastUploadErrorRef = useRef("");
  const [localFileMeta, setLocalFileMeta] = useState<{
    widthPx: number;
    heightPx: number;
    ext: string;
    isSvg: boolean;
    isPng: boolean;
    isSupportedImage: boolean;
    sizeBytes: number;
  } | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [savingMockup, setSavingMockup] = useState(false);
  const [submittingDesign, setSubmittingDesign] = useState(false);
  const [stepError, setStepError] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"Tất cả" | DesignStatus>("Tất cả");
  const [libraryPage, setLibraryPage] = useState(1);
  const [approvalPage, setApprovalPage] = useState(1);
  const [earningsPage, setEarningsPage] = useState(1);
  const [versionModalDesign, setVersionModalDesign] = useState<DesignItem | null>(null);
  const [signedPreviewLink, setSignedPreviewLink] = useState<{ title: string; url: string } | null>(null);

  // Mockup 2D editor state (Step 2)
  const [selectedBlankId, setSelectedBlankId] = useState<string>(FALLBACK_BLANKS[0].id);
  const [activePreviewColor, setActivePreviewColor] = useState("#22252A");
  const [sellingColors, setSellingColors] = useState<string[]>([
    "#22252A",
    "#1F2A44",
    "#F8FAFC",
  ]);
  const [mockupSide, setMockupSide] = useState<"Mặt trước" | "Mặt sau">("Mặt trước");
  const [frontEnabled, setFrontEnabled] = useState(true);
  const [backEnabled, setBackEnabled] = useState(false);
  const [backPreviewSrc, setBackPreviewSrc] = useState<string | null>(null);
  const backFileInputRef = useRef<HTMLInputElement | null>(null);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(-6);
  const [scale, setScale] = useState(100);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [editorPreviewMode, setEditorPreviewMode] = useState<"2d" | "3d">("2d");

  // Metadata state (Step 3 + shared)
  const [designName, setDesignName] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState("");
  const [designCategory, setDesignCategory] = useState("Nghệ thuật Việt");
  const [designTags, setDesignTags] = useState("nghệ thuật việt, đường phố, áo thun");
  const [designDescription, setDesignDescription] = useState("");
  const [basePrice, setBasePrice] = useState(329000);
  const [designLicense, setDesignLicense] = useState("Tôi là tác giả và sở hữu toàn bộ bản quyền");
  const [licenseUploaded, setLicenseUploaded] = useState(false);
  const [editingDesignId, setEditingDesignId] = useState<number | null>(null);
  const [editingApiDesignId, setEditingApiDesignId] = useState<string | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [wizardNotice, setWizardNotice] = useState("");

  const refreshDesignerData = async () => {
    if (!backendOnline) return;
    try {
      const [metaRes, desRes, earnRes] = await Promise.all([
        fetchDesignerMetaApi(),
        fetchDesignerDesignsApi(),
        fetchDesignerEarningsApi().catch(() => null),
      ]);
      setMeta(metaRes);
      if (metaRes.categories.length > 0) {
        setSelectedCategoryId((prev) => prev || metaRes.categories[0].category_id);
        setDesignCategory((prev) => prev || metaRes.categories[0].name);
      }
      const teeBlanks = metaRes.blankProducts.filter((b) => isTShirtBlank(b.name));
      const usableBlanks = teeBlanks.length > 0 ? teeBlanks : metaRes.blankProducts;
      if (usableBlanks.length > 0) {
        setSelectedBlankId((prev) =>
          usableBlanks.some((b) => b.blank_product_id === prev)
            ? prev
            : usableBlanks[0].blank_product_id,
        );
      }
      setLiveDesigns(desRes.items.map((row, idx) => mapApiDesignToUi(row, idx)));
      if (earnRes) setEarnings(earnRes);
    } catch {
      // keep existing state on transient error
    }
  };

  useEffect(() => {
    refreshDesignerData();
  }, [backendOnline]);

  const myItems =
    backendOnline && liveDesigns !== null ? liveDesigns : getDesignsForOwner(items, "DrMonekers");

  const filteredItems = myItems.filter(
    (item) =>
      (item.name.toLowerCase().includes(query.toLowerCase()) ||
        (item.tags || []).some((t) => t.toLowerCase().includes(query.toLowerCase()))) &&
      (statusFilter === "Tất cả" || item.status === statusFilter),
  );

  const blankOptions =
    meta && meta.blankProducts.length > 0
      ? (() => {
          const teeOnly = meta.blankProducts.filter((b) => isTShirtBlank(b.name));
          const pool = teeOnly.length > 0 ? teeOnly : meta.blankProducts;
          return pool.map((b) => ({ id: b.blank_product_id, name: b.name }));
        })()
      : FALLBACK_BLANKS;

  const currentBlankName =
    blankOptions.find((b) => b.id === selectedBlankId)?.name || blankOptions[0]?.name || "";
  const selectedGarmentSpec = resolveGarmentFromBlankName(currentBlankName);

  const currentCheck = FILE_PRESETS[filePreset];
  const isFileValid = backendOnline
    ? Boolean(uploadedFileStats && !uploadApiError)
    : fileUploaded &&
      currentCheck.formatOk &&
      currentCheck.sizeOk &&
      currentCheck.dimOk &&
      currentCheck.dpiOk &&
      currentCheck.dupOk;

  const canProceedStep2 = Boolean(
    isFileValid ||
      (selectedRealFile &&
        selectedRealFile.size <= 20 * 1024 * 1024 &&
        (localFileMeta ? localFileMeta.isSupportedImage : true)),
  );

  const startNewUpload = (step: 1 | 2 | 3 = 1) => {
    setEditingDesignId(null);
    setEditingApiDesignId(null);
    setUploadedApiDesignId(null);
    setUploadedFileStats(null);
    setSelectedRealFile(null);
    setLocalFileMeta(null);
    setRealPreviewSrc(null);
    setUploadApiError("");
    setUploadApiErrorCode("");
    setStepError("");
    setDesignName("");
    setDesignDescription("");
    setDesignTags("nghệ thuật việt, đường phố");
    setBasePrice(329000);
    setFilePreset("valid");
    setFileUploaded(!backendOnline);
    setFrontEnabled(true);
    setBackEnabled(false);
    setBackPreviewSrc(null);
    setWizardStep(step);
    setWizardNotice("");
    setActive(step === 2 ? "Mockup 2D" : "Tải mẫu mới");
  };

  const startResubmitFromRejected = (item: DesignItem) => {
    setEditingDesignId(item.id);
    setEditingApiDesignId(item.apiDesignId || null);
    setUploadedApiDesignId(item.status === "Bản nháp" ? item.apiDesignId || null : null);
    setUploadedFileStats(null);
    setSelectedRealFile(null);
    setLocalFileMeta(null);
    setRealPreviewSrc(item.image || null);
    setUploadApiError("");
    setUploadApiErrorCode("");
    setStepError("");
    setDesignName(item.name);
    setDesignCategory(item.category);
    const matchedCat = meta?.categories.find((c) => c.name === item.category);
    if (matchedCat) setSelectedCategoryId(matchedCat.category_id);
    setDesignTags((item.tags || []).join(", "));
    setDesignDescription(item.description || "");
    setBasePrice(item.basePrice || 329000);
    setDesignLicense(item.license || "Tôi là tác giả và sở hữu toàn bộ bản quyền");
    setFilePreset("valid");
    setFileUploaded(item.status === "Bản nháp" && Boolean(item.image));
    setFrontEnabled(true);
    setBackEnabled(false);
    setBackPreviewSrc(null);
    setWizardStep(1);
    setWizardNotice(`Đang tạo phiên bản v${(item.versionNo || 1) + 1} cho "${item.name}"`);
    setActive("Tải mẫu mới");
  };

  const handleRealFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    const isSvg = file.type === "image/svg+xml" || ext === "svg";
    const isPng = file.type === "image/png" || ext === "png";
    const isSupportedImage =
      isSvg ||
      isPng ||
      file.type.startsWith("image/") ||
      ["jpg", "jpeg", "webp", "gif", "avif"].includes(ext);

    setSelectedRealFile(file);
    setUploadedApiDesignId(null);
    setFileUploaded(true);
    setUploadApiError("");
    setUploadApiErrorCode("");
    setStepError("");
    setUploadedFileStats(null);
    setLocalFileMeta({
      widthPx: isSvg ? 3000 : 0,
      heightPx: isSvg ? 3000 : 0,
      ext: ext ? ext.toUpperCase() : isSvg ? "SVG" : isPng ? "PNG" : "IMG",
      isSvg,
      isPng,
      isSupportedImage,
      sizeBytes: file.size,
    });

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setRealPreviewSrc(reader.result);
    };
    reader.readAsDataURL(file);

    if (!isSvg && isSupportedImage) {
      const probeUrl = URL.createObjectURL(file);
      const probeImg = new Image();
      probeImg.onload = () => {
        setLocalFileMeta((prev) =>
          prev && prev.sizeBytes === file.size
            ? {
                ...prev,
                widthPx: probeImg.naturalWidth || 0,
                heightPx: probeImg.naturalHeight || 0,
              }
            : prev,
        );
        URL.revokeObjectURL(probeUrl);
      };
      probeImg.onerror = () => {
        setLocalFileMeta((prev) =>
          prev && prev.sizeBytes === file.size ? { ...prev, isSupportedImage: false } : prev,
        );
        URL.revokeObjectURL(probeUrl);
      };
      probeImg.src = probeUrl;
    }

    if (!designName.trim()) {
      const cleanTitle = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
      setDesignName(cleanTitle.length >= 2 ? cleanTitle : "Thiết kế mới");
    }
  };

  const preparePrintReadyArtworkFile = async (
    file: File,
  ): Promise<{ file: File; normalized: boolean }> => {
    const isSvg =
      file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg");
    if (isSvg) return { file, normalized: false };

    const imgUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Không thể đọc dữ liệu hình ảnh từ tệp đã chọn."));
        el.src = imgUrl;
      });
      const w = img.naturalWidth || 2400;
      const h = img.naturalHeight || 2400;
      const isPng =
        file.type === "image/png" || file.name.toLowerCase().endsWith(".png");

      if (isPng && w >= 2400 && h >= 2400 && file.size <= 18.5 * 1024 * 1024) {
        return { file, normalized: false };
      }

      const scale = Math.max(2400 / w, 2400 / h, 1);
      let targetW = Math.max(2400, Math.round(w * scale));
      let targetH = Math.max(2400, Math.round(h * scale));
      if (Math.max(targetW, targetH) > 3600) {
        const down = 3600 / Math.max(targetW, targetH);
        targetW = Math.max(2400, Math.round(targetW * down));
        targetH = Math.max(2400, Math.round(targetH * down));
      }

      const renderBlob = async (cw: number, ch: number, innerMax?: number) => {
        const canvas = document.createElement("canvas");
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Trình duyệt không hỗ trợ xử lý ảnh Canvas.");
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        if (innerMax) {
          const fit = Math.min(innerMax / w, innerMax / h);
          const dw = Math.round(w * fit);
          const dh = Math.round(h * fit);
          ctx.drawImage(img, Math.round((cw - dw) / 2), Math.round((ch - dh) / 2), dw, dh);
        } else {
          ctx.drawImage(img, 0, 0, cw, ch);
        }
        return new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error("Không thể xuất tệp PNG chuẩn in."))),
            "image/png",
          );
        });
      };

      let blob = await renderBlob(targetW, targetH);
      const maxNormalizedBytes = 18.5 * 1024 * 1024;
      if (blob.size > maxNormalizedBytes) {
        for (const innerMax of [2400, 2048, 1720, 1440, 1200, 960]) {
          blob = await renderBlob(2400, 2400, innerMax);
          if (blob.size <= maxNormalizedBytes) break;
        }
      }

      const baseName = file.name.replace(/\.[^.]+$/, "") || "artwork";
      const pngFile = new File([blob], `${baseName}.png`, { type: "image/png" });
      return { file: pngFile, normalized: true };
    } finally {
      URL.revokeObjectURL(imgUrl);
    }
  };

  const ensureDesignerMetaLoaded = async () => {
    if (meta && meta.categories.length > 0 && meta.blankProducts.length > 0) {
      return meta;
    }
    const fetched = await fetchDesignerMetaApi();
    setMeta(fetched);
    if (fetched.categories.length > 0) {
      setSelectedCategoryId((prev) => prev || fetched.categories[0].category_id);
      setDesignCategory((prev) => prev || fetched.categories[0].name);
    }
    const teeBlanks = fetched.blankProducts.filter((b) => isTShirtBlank(b.name));
    const usableBlanks = teeBlanks.length > 0 ? teeBlanks : fetched.blankProducts;
    if (usableBlanks.length > 0) {
      setSelectedBlankId((prev) =>
        usableBlanks.some((b) => b.blank_product_id === prev)
          ? prev
          : usableBlanks[0].blank_product_id,
      );
    }
    return fetched;
  };

  const uploadAndValidateStep1 = async (): Promise<string | undefined> => {
    setUploadApiError("");
    setUploadApiErrorCode("");
    lastUploadErrorRef.current = "";
    setStepError("");
    if (!backendOnline) {
      setActive("Tải mẫu mới");
      setWizardStep(2);
      return undefined;
    }

    if (!selectedRealFile) {
      const msg = "Vui lòng chọn tệp PNG, JPG, WebP hoặc SVG từ máy tính trước khi tải lên.";
      lastUploadErrorRef.current = msg;
      setUploadApiErrorCode("MISSING_FILE");
      setUploadApiError(msg);
      return undefined;
    }

    setUploadingFile(true);
    try {
      const liveMeta = await ensureDesignerMetaLoaded();
      const catId = selectedCategoryId || liveMeta.categories[0]?.category_id;
      if (!catId) {
        const msg = "Không tìm thấy danh mục hệ thống. Vui lòng tải lại trang.";
        lastUploadErrorRef.current = msg;
        setUploadApiErrorCode("MISSING_CATEGORY");
        setUploadApiError(msg);
        return undefined;
      }

      const prepared = await preparePrintReadyArtworkFile(selectedRealFile);
      const rawTitle = designName.trim() || prepared.file.name.replace(/\.[^.]+$/, "").trim();
      const safeTitle = rawTitle.length >= 2 ? rawTitle : "Thiết kế mới";
      const fd = new FormData();
      fd.append("file", prepared.file);
      fd.append("declaredDpi", "300");
      fd.append("title", safeTitle);
      fd.append("categoryId", catId);
      fd.append("license", designLicense);
      if (designDescription.trim()) fd.append("description", designDescription.trim());
      if (designTags.trim()) fd.append("tags", designTags.trim());
      if (editingApiDesignId) fd.append("designId", editingApiDesignId);

      const res = await uploadDesignerArtworkApi(fd);
      setUploadedApiDesignId(res.designId);
      setEditingApiDesignId(res.designId);
      setUploadedFileStats({
        fileName: prepared.file.name,
        sizeMb: (prepared.file.size / (1024 * 1024)).toFixed(2),
        format: res.format,
        widthPx: res.widthPx,
        heightPx: res.heightPx,
        dpi: res.dpi,
        signedPreviewUrl: res.signedPreviewUrl,
      });
      await refreshDesignerData();
      return res.designId;
    } catch (err) {
      setUploadedFileStats(null);
      if (err instanceof ApiClientError) {
        lastUploadErrorRef.current = err.message;
        setUploadApiErrorCode(err.code || "UPLOAD_FAILED");
        setUploadApiError(err.message);
      } else {
        const msg =
          err instanceof Error && err.message
            ? `Không thể tải lên tệp: ${err.message}`
            : "Không thể kết nối máy chủ khi kiểm tra tệp thiết kế. Vui lòng thử lại.";
        lastUploadErrorRef.current = msg;
        setUploadApiErrorCode("UPLOAD_FAILED");
        setUploadApiError(msg);
      }
      return undefined;
    } finally {
      setUploadingFile(false);
    }
  };

  const handleProceedToStep2 = async () => {
    setStepError("");
    if (backendOnline && !uploadedApiDesignId) {
      const designId = await uploadAndValidateStep1();
      if (!designId) return;
    }
    setActive("Tải mẫu mới");
    setWizardStep(2);
  };

  const handleBackFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackPreviewSrc(URL.createObjectURL(file));
    setBackEnabled(true);
    setMockupSide("Mặt sau");
    e.target.value = "";
  };

  const handleSaveMockupStep2 = async () => {
    setStepError("");
    if (!frontEnabled && !backEnabled) {
      setStepError("Vui lòng bật ít nhất 1 mặt in (Mặt trước hoặc Mặt sau) trước khi lưu.");
      return;
    }
    if (backendOnline) {
      setSavingMockup(true);
      try {
        const designId = uploadedApiDesignId || (await uploadAndValidateStep1());
        if (!designId) {
          if (!selectedRealFile) {
            setActive("Tải mẫu mới");
            setWizardStep(1);
            setStepError("Vui lòng chọn và tải lên tệp thiết kế ở Bước 1 trước khi lưu Mockup.");
          } else {
            // Giữ nguyên Bước 2 để không làm mất cấu hình mockup vừa chỉnh
            setStepError(
              lastUploadErrorRef.current
                ? `Chưa thể lưu tệp thiết kế lên máy chủ (${lastUploadErrorRef.current}). Cấu hình mockup vẫn được giữ nguyên — bạn có thể thử lại hoặc quay lại Bước 1 để đổi tệp.`
                : "Chưa thể lưu tệp thiết kế lên máy chủ nên chưa qua được Bước 3. Bạn có thể bấm Quay lại Bước 1 để đổi tệp hoặc thử lại.",
            );
          }
          return;
        }
        const liveMeta = await ensureDesignerMetaLoaded();
        const teeBlanks = liveMeta.blankProducts.filter((b) => isTShirtBlank(b.name));
        const usableBlanks = teeBlanks.length > 0 ? teeBlanks : liveMeta.blankProducts;
        const blankProductId = usableBlanks.some((b) => b.blank_product_id === selectedBlankId)
          ? selectedBlankId
          : usableBlanks[0]?.blank_product_id || selectedBlankId;

        const swatchName =
          COLOR_SWATCHES.find((c) => c.hex === activePreviewColor)?.name || "Đen Classic";
        if (frontEnabled) {
          await saveDesignerMockupApi(designId, {
            blankProductId,
            placement: "FRONT",
            color: swatchName,
            scale: Number((scale / 100).toFixed(2)),
            offsetX,
            offsetY,
            rotationDeg,
            isPrimary: true,
          });
        }
        if (backEnabled) {
          await saveDesignerMockupApi(designId, {
            blankProductId,
            placement: "BACK",
            color: swatchName,
            scale: Number((scale / 100).toFixed(2)),
            offsetX,
            offsetY,
            rotationDeg,
            isPrimary: !frontEnabled,
          });
        }
      } catch (err) {
        setStepError(
          err instanceof ApiClientError ? err.message : "Không thể lưu cấu hình mockup 2D.",
        );
        return;
      } finally {
        setSavingMockup(false);
      }
    }
    setActive("Tải mẫu mới");
    setWizardStep(3);
  };

  const toggleSellingColor = (hex: string) => {
    setSellingColors((prev) => {
      if (prev.includes(hex)) {
        if (prev.length === 1) return prev;
        return prev.filter((c) => c !== hex);
      }
      return [...prev, hex];
    });
    setActivePreviewColor(hex);
  };

  const saveOrSubmitDesign = async (targetStatus: "Bản nháp" | "Chờ duyệt") => {
    setStepError("");
    if (backendOnline) {
      const targetDesignId = uploadedApiDesignId;
      if (!targetDesignId) {
        setConfirmSubmitOpen(false);
        setActive("Tải mẫu mới");
        setWizardStep(1);
        setStepError("Vui lòng hoàn tất tải tệp ở Bước 1 trước.");
        return;
      }
      if (targetStatus === "Bản nháp") {
        setConfirmSubmitOpen(false);
        await refreshDesignerData();
        setWizardStep(1);
        setActive("Thư viện mẫu");
        return;
      }

      setSubmittingDesign(true);
      try {
        await submitDesignerDesignApi(targetDesignId, {
          basePrice,
          license: designLicense,
        });
        await refreshDesignerData();
        setConfirmSubmitOpen(false);
        setEditingDesignId(null);
        setEditingApiDesignId(null);
        setUploadedApiDesignId(null);
        setWizardStep(1);
        setActive("Thư viện mẫu");
      } catch (err) {
        setStepError(
          err instanceof ApiClientError
            ? err.message
            : "Không thể gửi kiểm duyệt thiết kế.",
        );
      } finally {
        setSubmittingDesign(false);
      }
      return;
    }

    // Offline fallback
    const now = new Date();
    const formattedDate = [
      String(now.getDate()).padStart(2, "0"),
      String(now.getMonth() + 1).padStart(2, "0"),
      now.getFullYear(),
    ].join("/");

    const parsedTags = designTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    if (editingDesignId) {
      setItems((current) =>
        current.map((design) => {
          if (design.id !== editingDesignId) return design;
          const nextVer = (design.versionNo || 1) + 1;
          return {
            ...design,
            name: designName.trim() || design.name,
            category: designCategory,
            tags: parsedTags,
            description: designDescription.trim() || design.description,
            basePrice,
            date: formattedDate,
            submitted: targetStatus === "Chờ duyệt" ? `${formattedDate} - Vừa gửi` : design.submitted,
            status: targetStatus,
            versionNo: nextVer,
            versions: [
              ...(design.versions || []),
              {
                versionNo: nextVer,
                createdAt: formattedDate,
                resolution: "4800 × 5600 px",
                dpi: 300,
                note:
                  targetStatus === "Chờ duyệt"
                    ? "Đã khắc phục lỗi và gửi kiểm duyệt lại"
                    : "Lưu nháp phiên bản mới",
              },
            ],
            reason: undefined,
            reasonCode: undefined,
            license: designLicense,
            proof: licenseUploaded ? "license-commercial.pdf - 1,8 MB" : design.proof,
            resolution: "4800 × 5600 px",
            dpi: 300,
            placement: {
              blankProduct: currentBlankName,
              side: mockupSide,
              availableColors: sellingColors,
              offsetX,
              offsetY,
              scale: scale / 100,
              rotationDeg,
            },
          };
        }),
      );
    } else {
      const newId = Math.max(...items.map((item) => item.id), 0) + 1;
      const newDesign: DesignItem = {
        id: newId,
        name: designName.trim() || "Artwork mới",
        category: designCategory,
        tags: parsedTags,
        description: designDescription.trim() || "Thiết kế áo thun nguyên bản.",
        basePrice,
        date: formattedDate,
        submitted: targetStatus === "Chờ duyệt" ? `${formattedDate} - Vừa gửi` : undefined,
        status: targetStatus,
        versionNo: 1,
        versions: [
          {
            versionNo: 1,
            createdAt: formattedDate,
            resolution: "4800 × 5600 px",
            dpi: 300,
            note: targetStatus === "Chờ duyệt" ? "Gửi kiểm duyệt lần đầu" : "Lưu bản nháp",
          },
        ],
        image: realPreviewSrc || photos[2],
        designer: authUserName || "DrMonekers",
        license: designLicense,
        proof: licenseUploaded ? "license-commercial.pdf - 1,8 MB" : "Tự khai báo bản quyền gốc",
        resolution: "4800 × 5600 px",
        dpi: 300,
        placement: {
          blankProduct: currentBlankName,
          side: mockupSide,
          availableColors: sellingColors,
          offsetX,
          offsetY,
          scale: scale / 100,
          rotationDeg,
        },
      };
      setItems((current) => [newDesign, ...current]);
    }

    setConfirmSubmitOpen(false);
    setEditingDesignId(null);
    setWizardStep(1);
    setActive("Thư viện mẫu");
  };

  const openOriginalSignedUrl = async (item: DesignItem) => {
    if (!backendOnline || !item.apiDesignId) return;
    try {
      const res = await fetchDesignerSignedUrlApi(item.apiDesignId);
      setSignedPreviewLink({ title: item.name, url: res.url });
    } catch (err) {
      setStepError(err instanceof ApiClientError ? err.message : "Không thể lấy Signed URL.");
    }
  };

  const pageHead = (kicker: string, title: string, description: string) => (
    <div className="dash-head designer-page-head">
      <div>
        <p>{kicker}</p>
        <h1>{title}</h1>
        <span>{description}</span>
      </div>
      <button className="primary dark" onClick={() => startNewUpload(1)}>
        <Icon name="plus" /> Tải mẫu thiết kế mới
      </button>
    </div>
  );

  const countByStatus = (st: DesignStatus) => myItems.filter((i) => i.status === st).length;

  if (active === "Thư viện mẫu") {
    return (
      <DashboardShell
        role="designer"
        active={active}
        setActive={setActive}
        displayName={authUserName}
        onOpenArtistShop={
          onOpenArtistShop ? () => onOpenArtistShop(authUserName || "DrMonekers") : undefined
        }
      >
        {pageHead(
          "Kho sáng tạo",
          "Thư viện mẫu thiết kế",
          "Quản lý bộ sưu tập thiết kế theo 6 trạng thái và xử lý phản hồi kiểm duyệt.",
        )}

        {signedPreviewLink && (
          <div className="p3-signed-bar" style={{ background: "var(--brand-primary-soft)", borderColor: "var(--brand-primary)", marginBottom: 14 }}>
            <span>
              <Icon name="lock" size={14} /> Liên kết bảo mật 15 phút cho <b>{signedPreviewLink.title}</b>:{" "}
              <span title={signedPreviewLink.url}>{shortFileName(signedPreviewLink.url, 28)}</span>
              <a href={signedPreviewLink.url} target="_blank" rel="noreferrer" style={{ textDecoration: "underline", fontWeight: 700 }}>
                Mở tệp gốc trong tab mới
              </a>
            </span>
            <button className="outline" onClick={() => setSignedPreviewLink(null)}>
              Đóng
            </button>
          </div>
        )}

        <section className="designer-panel library-panel">
          <div className="tc-status-filter-pills">
            <button
              className={statusFilter === "Tất cả" ? "active" : ""}
              onClick={() => {
                setStatusFilter("Tất cả");
                setLibraryPage(1);
              }}
            >
              Tất cả ({myItems.length})
            </button>
            {DESIGN_STATUSES.map((st) => (
              <button
                key={st}
                className={statusFilter === st ? "active" : ""}
                onClick={() => {
                  setStatusFilter(st);
                  setLibraryPage(1);
                }}
              >
                {displayDesignStatus(st)} ({countByStatus(st)})
              </button>
            ))}
          </div>

          <div className="library-tools" style={{ marginTop: "14px" }}>
            <label className="designer-search">
              <Icon name="search" size={17} />
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setLibraryPage(1);
                }}
                placeholder="Tìm theo tên thiết kế hoặc tag..."
              />
            </label>
          </div>

          <div className="tc-library-cards">
            {filteredItems.slice((libraryPage - 1) * 8, libraryPage * 8).map((item) => (
              <article className="tc-design-library-card" key={item.apiDesignId || item.id}>
                <img src={item.image} alt={item.name} />
                <div className="tc-design-library-main">
                  <div className="tc-design-library-top">
                    <i className={`tc-status-badge ${designStatusClass(item.status)}`}>
                      {displayDesignStatus(item.status)}
                    </i>
                    <span className="tc-version-pill">Phiên bản v{item.versionNo || 1}</span>
                    <small>{item.date}</small>
                  </div>
                  <h3>{item.name}</h3>
                  <p>
                    {item.category} - Giá bán đề xuất:{" "}
                    <b>{formatPrice(item.basePrice || 329000)}</b>
                    {typeof item.sales === "number" && ` - Đã bán ${item.sales}`}
                  </p>

                  {item.status === "Từ chối" && item.reason && (
                    <div className="tc-alert-banner danger" style={{ marginTop: "10px" }}>
                      <Icon name="alert" size={16} />
                      <div>
                        <b>Lý do từ chối ({humanizeStatusOrEnum(item.reasonCode || "REVIEW")})</b>
                        <p>{item.reason}</p>
                      </div>
                    </div>
                  )}

                  {item.status === "Đã gỡ (SHTT)" && (
                    <div className="tc-alert-banner danger" style={{ marginTop: "10px" }}>
                      <Icon name="ban" size={16} />
                      <div>
                        <b>Thông báo gỡ mẫu vi phạm bản quyền</b>
                        <p>{item.reason || "Mẫu đã bị ẩn khỏi cửa hàng theo yêu cầu bản quyền."}</p>
                      </div>
                    </div>
                  )}
                </div>

                <div className="tc-design-library-actions">
                  {(item.status === "Từ chối" || item.status === "Bản nháp") && (
                    <button
                      className="primary dark"
                      onClick={() => startResubmitFromRejected(item)}
                    >
                      {item.status === "Từ chối"
                        ? "Chỉnh sửa & Gửi phiên bản mới"
                        : "Tiếp tục hoàn thiện"}
                    </button>
                  )}
                  {item.status === "Bản nháp" && (
                    <button
                      type="button"
                      className="outline"
                      style={{ color: "#b91c1c", borderColor: "#fca5a5" }}
                      onClick={async () => {
                        if (!window.confirm(`Bạn có chắc muốn xóa bản nháp "${item.name}"?`)) return;
                        if (backendOnline && item.apiDesignId) {
                          try {
                            await deleteDesignerDesignApi(item.apiDesignId);
                            await refreshDesignerData();
                          } catch (err) {
                            window.alert(
                              err instanceof ApiClientError ? err.message : "Không thể xóa bản nháp.",
                            );
                          }
                        } else {
                          setItems((prev) => prev.filter((x) => x.id !== item.id));
                        }
                      }}
                    >
                      Xóa bản nháp
                    </button>
                  )}
                </div>
              </article>
            ))}
            {!filteredItems.length && (
              <div className="empty-state">Không tìm thấy thiết kế phù hợp với bộ lọc.</div>
            )}
          </div>

          <PaginationBar
            page={libraryPage}
            totalItems={filteredItems.length}
            pageSize={8}
            onPageChange={setLibraryPage}
            itemLabel="mẫu thiết kế"
          />
        </section>

        <Modal open={Boolean(versionModalDesign)} onClose={() => setVersionModalDesign(null)}>
          <p className="page-kicker">Phiên bản bất biến</p>
          <h2>Lịch sử phiên bản - {versionModalDesign?.name}</h2>
          <div className="tc-version-list">
            {(versionModalDesign?.versions || [
              {
                versionNo: versionModalDesign?.versionNo || 1,
                createdAt: versionModalDesign?.date || "Hôm nay",
                resolution: versionModalDesign?.resolution || "4800 × 5600 px",
                dpi: versionModalDesign?.dpi || 300,
                note: "Phiên bản hiện tại",
              },
            ]).map((ver) => (
              <div className="tc-version-row" key={ver.versionNo}>
                <b>v{ver.versionNo}</b>
                <div>
                  <span>
                    {ver.resolution} - {ver.dpi} DPI
                  </span>
                  <small>
                    {ver.createdAt} — {ver.note}
                  </small>
                </div>
              </div>
            ))}
          </div>
          <div className="review-dialog-actions" style={{ marginTop: "16px" }}>
            <button className="primary dark" onClick={() => setVersionModalDesign(null)}>
              Đóng
            </button>
          </div>
        </Modal>
      </DashboardShell>
    );
  }

  if (active === "Tải mẫu mới" || active === "Mockup 2D") {
    const activeStep = active === "Mockup 2D" ? 2 : wizardStep;
    return (
      <DashboardShell
        role="designer"
        active={active}
        setActive={setActive}
        displayName={authUserName}
        onOpenArtistShop={
          onOpenArtistShop ? () => onOpenArtistShop(authUserName || "DrMonekers") : undefined
        }
      >
        <div className="dash-head designer-page-head">
          <div>
            <p>{wizardNotice || "Quy trình tạo mẫu 3 bước"}</p>
            <h1>Tải mẫu &amp; Tạo ảnh xem trước</h1>
            <span>
              Tải tệp thiết kế lên kho lưu trữ bảo mật, kiểm tra tiêu chí in ấn, ghép lên phôi áo và gửi duyệt.
            </span>
          </div>
          <button className="outline" onClick={() => saveOrSubmitDesign("Bản nháp")}>
            Lưu nháp (Bản nháp)
          </button>
        </div>

        <div className="tc-wizard-stepper">
          {(
            [
              [1, "Bước 1: Tải file & Kiểm tra tự động"],
              [2, "Bước 2: Ghép Mockup 2D trên phôi áo"],
              [3, "Bước 3: Nhập thông tin & Gửi duyệt"],
            ] as const
          ).map(([num, label]) => (
            <button
              key={num}
              className={activeStep === num ? "active" : activeStep > num ? "done" : ""}
              disabled={
                uploadingFile ||
                savingMockup ||
                (num === 2 && !canProceedStep2 && !uploadedApiDesignId) ||
                (num === 3 && activeStep === 1)
              }
              onClick={() => {
                if (num === 2 && activeStep === 1) return handleProceedToStep2();
                if (num === 3 && activeStep === 2) return handleSaveMockupStep2();
                if (num === 3 && activeStep === 3) return;
                setActive("Tải mẫu mới");
                setWizardStep(num);
              }}
            >
              <i>{activeStep > num ? "✓" : num}</i>
              <span>{label}</span>
            </button>
          ))}
        </div>

        {stepError && (
          <div className="tc-alert-banner danger" style={{ marginBottom: 14 }}>
            <Icon name="alert" size={18} />
            <span>{stepError}</span>
          </div>
        )}

        {activeStep === 1 && (
          <section className="designer-panel tc-wizard-card">
            {demoMode && !backendOnline && (
              <div className="tc-file-preset-bar">
                <span>Mô phỏng kết quả kiểm tra file tự động:</span>
                <div>
                  {(
                    [
                      ["valid", "Hợp lệ (5/5 đạt)"],
                      ["low_dpi", "Lỗi DPI thấp (<300 DPI)"],
                      ["bad_format", "Lỗi sai định dạng / >20MB"],
                      ["duplicate", "Lỗi trùng file gốc"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      className={filePreset === key ? "active" : ""}
                      onClick={() => {
                        setFilePreset(key);
                        setFileUploaded(true);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {backendOnline && (
              <div className="form-grid" style={{ marginBottom: 14 }}>
                <label>
                  Tên tác phẩm *
                  <input
                    value={designName}
                    onChange={(e) => setDesignName(e.target.value)}
                    placeholder="Ví dụ: Phố Đêm Sài Gòn"
                  />
                </label>
                <label>
                  Danh mục thiết kế *
                  <select
                    value={selectedCategoryId}
                    onChange={(e) => {
                      const catId = e.target.value;
                      setSelectedCategoryId(catId);
                      const found = meta?.categories.find((c) => c.category_id === catId);
                      if (found) setDesignCategory(found.name);
                    }}
                  >
                    {(meta?.categories || []).map((c) => (
                      <option key={c.category_id} value={c.category_id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            <input
              ref={fileInputRef}
              disabled={uploadingFile || savingMockup}
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={handleRealFileSelect}
              style={{ display: "none" }}
            />

            <div
              className={`upload-zone ${
                isFileValid
                  ? "uploaded"
                  : uploadApiError || (!backendOnline && fileUploaded && !isFileValid)
                    ? "tc-upload-error"
                    : ""
              }`}
              style={{ cursor: "pointer" }}
              onClick={() => (backendOnline ? fileInputRef.current?.click() : setFileUploaded(true))}
            >
              {realPreviewSrc && (
                <img
                  src={realPreviewSrc}
                  alt="Xem trước artwork"
                  style={{
                    width: 84,
                    height: 84,
                    objectFit: "contain",
                    borderRadius: 8,
                    border: "1px solid #e5e7eb",
                    background: "#ffffff",
                    marginBottom: 8,
                  }}
                />
              )}
              <Icon
                name={
                  isFileValid
                    ? "check"
                    : uploadApiError || (!backendOnline && fileUploaded && !isFileValid)
                      ? "alert"
                      : "upload"
                }
                size={34}
              />
              <h3>
                {uploadedFileStats
                  ? uploadedFileStats.fileName
                  : selectedRealFile
                    ? selectedRealFile.name
                    : !backendOnline && fileUploaded
                      ? currentCheck.fileName
                      : "Chọn hoặc kéo thả tệp PNG (≥300 DPI, ≥2400×2400px) hoặc SVG"}
              </h3>
              <p>
                {uploadedFileStats
                  ? `${uploadedFileStats.format} - ${uploadedFileStats.widthPx}×${uploadedFileStats.heightPx} px - ${uploadedFileStats.dpi} DPI - ${uploadedFileStats.sizeMb} MB`
                  : selectedRealFile
                    ? `${(selectedRealFile.size / (1024 * 1024)).toFixed(2)} MB — Bấm "Kiểm tra & Tải lên" bên dưới`
                    : "Hỗ trợ PNG nền trong suốt hoặc SVG - Tối đa 20 MB - ≥ 2400×2400 px - ≥ 300 DPI"}
              </p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
              >
                Chọn tệp từ máy
              </button>
            </div>

            {backendOnline && selectedRealFile && !uploadedFileStats && (
              <div style={{ marginTop: 14, display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="primary dark"
                  disabled={uploadingFile}
                  onClick={uploadAndValidateStep1}
                >
                  {uploadingFile
                    ? "Đang kiểm tra tiêu chí & tải lên..."
                    : "Kiểm tra & Tải lên"}
                </button>
              </div>
            )}

            {(uploadApiError || (!backendOnline && currentCheck.summaryError)) && (
              <div
                className={`tc-alert-banner ${uploadApiError ? "danger" : canProceedStep2 ? "warning" : "danger"}`}
                style={{
                  marginTop: "14px",
                  ...(!uploadApiError && canProceedStep2
                    ? { background: "#fffbeb", borderColor: "#f59e0b", color: "#92400e" }
                    : {}),
                }}
              >
                <Icon name="alert" size={18} />
                <div>
                  <b>
                    {uploadApiErrorCode === "DUPLICATE_FILE_HASH"
                      ? "Tệp thiết kế bị trùng lặp trên hệ thống"
                      : uploadApiError
                        ? "Không thể hoàn tất tải lên & kiểm tra"
                        : canProceedStep2
                          ? "Cảnh báo độ phân giải thấp (vẫn xem thử 2D & 3D ở Bước 2)"
                          : "Không thể chuyển sang Bước 2"}
                  </b>
                  <p>{uploadApiError || currentCheck.summaryError}</p>
                </div>
              </div>
            )}

            <h3 style={{ marginTop: "20px", marginBottom: "10px", fontSize: "15px", fontWeight: 700 }}>
              Kết quả kiểm tra kỹ thuật tự động (5 tiêu chí)
            </h3>
            <div className="tc-validator-table">
              {(uploadedFileStats
                ? ([
                    ["1. Định dạng tệp (PNG nền trong / SVG)", `${uploadedFileStats.format} đạt chuẩn`, "ok", "Đạt chuẩn"],
                    ["2. Dung lượng tệp (≤ 20 MB)", `${uploadedFileStats.sizeMb} MB (≤ 20 MB)`, "ok", "Đạt chuẩn"],
                    [
                      "3. Kích thước vùng in (≥ 2400 × 2400 px)",
                      `${uploadedFileStats.widthPx} × ${uploadedFileStats.heightPx} px`,
                      "ok",
                      "Đạt chuẩn",
                    ],
                    ["4. Độ phân giải in ấn (≥ 300 DPI)", `${uploadedFileStats.dpi} DPI`, "ok", "Đạt chuẩn"],
                    ["5. Kiểm tra trùng lặp tệp", "Không trùng lặp mẫu đã xuất bản", "ok", "Đạt chuẩn"],
                  ] as const)
                : backendOnline
                  ? (() => {
                      const errCode = uploadApiErrorCode;
                      const sizeMb = selectedRealFile
                        ? (selectedRealFile.size / (1024 * 1024)).toFixed(2)
                        : null;
                      const sizeOk = selectedRealFile ? selectedRealFile.size <= 20 * 1024 * 1024 : null;
                      const fmtState: "ok" | "fail" | "pending" =
                        errCode === "INVALID_FILE_FORMAT"
                          ? "fail"
                          : !localFileMeta
                            ? "pending"
                            : !localFileMeta.isSupportedImage
                              ? "fail"
                              : localFileMeta.isPng || localFileMeta.isSvg
                                ? "ok"
                                : "pending";
                      const fmtText =
                        errCode === "INVALID_FILE_FORMAT"
                          ? "Định dạng không hợp lệ hoặc tệp ảnh bị hỏng"
                          : !localFileMeta
                            ? "Chờ chọn tệp thiết kế"
                            : !localFileMeta.isSupportedImage
                              ? `${localFileMeta.ext} (không phải tệp ảnh hợp lệ)`
                              : localFileMeta.isPng || localFileMeta.isSvg
                                ? `${localFileMeta.ext} đạt chuẩn`
                                : `${localFileMeta.ext} (tự động chuyển sang PNG khi tải lên)`;
                      const sizeState: "ok" | "fail" | "pending" =
                        errCode === "FILE_TOO_LARGE" || errCode === "LIMIT_FILE_SIZE"
                          ? "fail"
                          : sizeOk === null
                            ? "pending"
                            : sizeOk
                              ? "ok"
                              : "fail";
                      const sizeText =
                        sizeMb !== null
                          ? `${sizeMb} MB (${sizeOk ? "≤ 20 MB" : "> 20 MB"})`
                          : "Chờ chọn tệp thiết kế";
                      const dimState: "ok" | "fail" | "pending" =
                        errCode === "LOW_PRINT_QUALITY"
                          ? "fail"
                          : !localFileMeta || (!localFileMeta.isSvg && localFileMeta.widthPx === 0)
                            ? "pending"
                            : localFileMeta.isSvg ||
                                (localFileMeta.widthPx >= 2400 && localFileMeta.heightPx >= 2400)
                              ? "ok"
                              : "pending";
                      const dimText = !localFileMeta
                        ? "Chờ chọn tệp thiết kế"
                        : localFileMeta.isSvg
                          ? "Vector SVG (không giới hạn điểm ảnh)"
                          : localFileMeta.widthPx > 0
                            ? localFileMeta.widthPx >= 2400 && localFileMeta.heightPx >= 2400
                              ? `${localFileMeta.widthPx} × ${localFileMeta.heightPx} px`
                              : `${localFileMeta.widthPx} × ${localFileMeta.heightPx} px (tự nâng ≥ 2400×2400 px khi tải lên)`
                            : "Đang đọc kích thước ảnh...";
                      const dpiState: "ok" | "fail" | "pending" =
                        errCode === "LOW_PRINT_QUALITY"
                          ? "fail"
                          : "pending";
                      const dpiText =
                        errCode === "LOW_PRINT_QUALITY"
                          ? "Độ phân giải dưới chuẩn 300 DPI"
                          : selectedRealFile
                            ? "Tự chuẩn hóa 300 DPI khi tải lên"
                            : "Chờ chọn tệp thiết kế";
                      const dupState: "ok" | "fail" | "pending" =
                        errCode === "DUPLICATE_FILE_HASH" ? "fail" : "pending";
                      const dupText =
                        errCode === "DUPLICATE_FILE_HASH"
                          ? "Trùng lặp tệp thiết kế đã tồn tại trên hệ thống"
                          : selectedRealFile
                            ? "Kiểm tra trên máy chủ khi tải lên"
                            : "Chờ chọn tệp thiết kế";
                      return [
                        [
                          "1. Định dạng tệp (PNG nền trong / SVG)",
                          fmtText,
                          fmtState,
                          fmtState === "ok" ? "Đạt chuẩn" : fmtState === "fail" ? "Không đạt" : localFileMeta && localFileMeta.isSupportedImage ? "Tự chuẩn hóa" : "Chưa kiểm tra",
                        ],
                        [
                          "2. Dung lượng tệp (≤ 20 MB)",
                          sizeText,
                          sizeState,
                          sizeState === "ok" ? "Đạt chuẩn" : sizeState === "fail" ? "Không đạt" : "Chưa kiểm tra",
                        ],
                        [
                          "3. Kích thước vùng in (≥ 2400 × 2400 px)",
                          dimText,
                          dimState,
                          dimState === "ok" ? "Đạt chuẩn" : dimState === "fail" ? "Không đạt" : localFileMeta && localFileMeta.widthPx > 0 ? "Tự nâng chuẩn" : "Chưa kiểm tra",
                        ],
                        [
                          "4. Độ phân giải in ấn (≥ 300 DPI)",
                          dpiText,
                          dpiState,
                          dpiState === "fail" ? "Không đạt" : selectedRealFile ? "Chờ tải lên" : "Chưa kiểm tra",
                        ],
                        [
                          "5. Kiểm tra trùng lặp tác phẩm",
                          dupText,
                          dupState,
                          dupState === "fail" ? "Không đạt" : selectedRealFile ? "Chờ tải lên" : "Chưa kiểm tra",
                        ],
                      ] as const;
                    })()
                  : ([
                      ["1. Định dạng tệp (PNG nền trong / SVG)", currentCheck.formatLabel, currentCheck.formatOk ? "ok" : "fail", currentCheck.formatOk ? "Đạt chuẩn" : "Không đạt"],
                      ["2. Dung lượng tệp (≤ 20 MB)", currentCheck.sizeLabel, currentCheck.sizeOk ? "ok" : "fail", currentCheck.sizeOk ? "Đạt chuẩn" : "Không đạt"],
                      ["3. Kích thước vùng in (≥ 2400 × 2400 px)", currentCheck.dimLabel, currentCheck.dimOk ? "ok" : "fail", currentCheck.dimOk ? "Đạt chuẩn" : "Không đạt"],
                      ["4. Độ phân giải in ấn (≥ 300 DPI)", currentCheck.dpiLabel, currentCheck.dpiOk ? "ok" : "fail", currentCheck.dpiOk ? "Đạt chuẩn" : "Không đạt"],
                      ["5. Kiểm tra trùng lặp tác phẩm", currentCheck.dupLabel, currentCheck.dupOk ? "ok" : "fail", currentCheck.dupOk ? "Đạt chuẩn" : "Không đạt"],
                    ] as const)
              ).map(([criterion, detailText, state, badgeLabel]) => (
                <div className="tc-validator-row" key={criterion}>
                  <b>{criterion}</b>
                  <span>{detailText}</span>
                  <i
                    className={`tc-status-badge ${
                      state === "ok"
                        ? "status-ok"
                        : state === "fail"
                          ? "status-fail"
                          : badgeLabel === "Tự chuẩn hóa" || badgeLabel === "Tự nâng chuẩn"
                            ? "info"
                            : "neutral"
                    }`}
                  >
                    {badgeLabel}
                  </i>
                </div>
              ))}
            </div>

            <div className="tc-wizard-footer">
              <button className="outline" onClick={() => setActive("Thư viện mẫu")}>
                Quay lại thư viện
              </button>
              <button
                className="add-main"
                disabled={uploadingFile || (!canProceedStep2 && !uploadedApiDesignId)}
                onClick={handleProceedToStep2}
              >
                {uploadingFile ? (
                  "Đang kiểm tra & tải lên..."
                ) : (
                  <>
                    Tiếp tục: Ghép Mockup 2D &amp; 3D <Icon name="arrow" />
                  </>
                )}
              </button>
            </div>
          </section>
        )}

        {activeStep === 2 && (
          <div className="tc-pr-editor-wrap">
            <div className="tc-pr-editor-main">
              <div className="tc-pr-tool-rail">
                <button
                  type="button"
                  title="Quay lại Bước 1"
                  onClick={() => {
                    setActive("Tải mẫu mới");
                    setWizardStep(1);
                  }}
                >
                  <Icon name="arrow" size={16} />
                  <span>Tải file</span>
                </button>
                <button
                  type="button"
                  className="active"
                  onClick={() => {
                    setOffsetX(0);
                    setOffsetY(-6);
                    setScale(100);
                    setRotationDeg(0);
                  }}
                >
                  <Icon name="image" size={16} />
                  <span>Vùng in</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMockupSide(mockupSide === "Mặt trước" ? "Mặt sau" : "Mặt trước")}
                >
                  <Icon name="refresh" size={16} />
                  <span>Đổi mặt</span>
                </button>
              </div>

              <section className="tc-pr-canvas-area">
                <div className="tc-pr-canvas-topbar">
                  {editorPreviewMode === "2d" ? (
                    <button
                      type="button"
                      className="outline"
                      style={{ padding: "5px 12px", fontSize: 12 }}
                      onClick={() => {
                        setOffsetX(0);
                        setOffsetY(0);
                        setScale(100);
                        setRotationDeg(0);
                      }}
                    >
                      Căn giữa vùng in
                    </button>
                  ) : (
                    <span style={{ fontSize: 12, color: "var(--color-text-secondary)", fontWeight: 600 }}>
                      Kéo chuột để xoay mô hình 3D 360°
                    </span>
                  )}
                  <div className="tc-pr-mode-seg">
                    <button
                      type="button"
                      className={editorPreviewMode === "2d" ? "active" : ""}
                      onClick={() => setEditorPreviewMode("2d")}
                    >
                      Chỉnh sửa 2D
                    </button>
                    <button
                      type="button"
                      className={editorPreviewMode === "3d" ? "active" : ""}
                      onClick={() => setEditorPreviewMode("3d")}
                    >
                      Xem 3D 360°
                    </button>
                  </div>
                </div>

                <div className="tc-pr-stage-center">
                  {editorPreviewMode === "3d" ? (
                    <div
                      style={{
                        position: "relative",
                        width: "100%",
                        height: 430,
                        borderRadius: 12,
                        overflow: "hidden",
                        border: "1px solid var(--color-border)",
                      }}
                    >
                      <Suspense
                        fallback={
                          <div style={{ padding: 40, color: "var(--color-text-secondary)", fontSize: 13 }}>
                            Đang tải mô hình 3D Studio cho Nhà thiết kế...
                          </div>
                        }
                      >
                        <Shirt3DViewer
                          shirtColor={activePreviewColor}
                          garment={selectedGarmentSpec.garment}
                          blankLabel={currentBlankName}
                          gender="Unisex"
                          fabricId={selectedGarmentSpec.fabricId}
                          frontEnabled={frontEnabled}
                          backEnabled={backEnabled}
                          backArtworkSrc={backEnabled ? backPreviewSrc || realPreviewSrc || photos[2] : null}
                          artwork={{
                            id: 999,
                            name: designName || "Mẫu thiết kế mới",
                            category: designCategory,
                            designer: authUserName || "DrMonekers",
                            imageSrc: realPreviewSrc || photos[2],
                          }}
                          printSide={mockupSide}
                        />
                      </Suspense>
                    </div>
                  ) : (
                    <MockupCanvas
                      shirtColor={activePreviewColor}
                      garment={selectedGarmentSpec.garment}
                      artworkSrc={
                        mockupSide === "Mặt trước"
                          ? frontEnabled
                            ? realPreviewSrc || photos[2]
                            : null
                          : backEnabled
                            ? backPreviewSrc || realPreviewSrc || photos[2]
                            : null
                      }
                      artworkAlt="Xem trước artwork trên áo"
                      printSide={mockupSide}
                      offsetX={offsetX}
                      offsetY={offsetY}
                      scale={scale}
                      rotationDeg={rotationDeg}
                      showSafeZone
                      onOffsetChange={(x, y) => {
                        setOffsetX(x);
                        setOffsetY(y);
                      }}
                    />
                  )}
                </div>

                <div className="tc-pr-view-pills">
                  {(["Mặt trước", "Mặt sau"] as const).map((side) => {
                    const hasArt = side === "Mặt trước" ? frontEnabled : backEnabled;
                    return (
                      <button
                        key={side}
                        type="button"
                        className={mockupSide === side ? "active" : ""}
                        onClick={() => setMockupSide(side)}
                      >
                        {side} ({hasArt ? "Có hình" : "Trơn"})
                      </button>
                    );
                  })}
                </div>
              </section>

              <aside className="tc-pr-inspector">
                <div className="mockup-title">
                  <div>
                    <p>Cấu hình phôi &amp; vị trí in</p>
                    <span>Vùng in 35×45 cm - {mockupSide}</span>
                  </div>
                </div>

                <label className="tc-editor-label">
                  Dòng phôi áo ({blankOptions.length} mẫu)
                  <select
                    value={selectedBlankId}
                    onChange={(e) => setSelectedBlankId(e.target.value)}
                  >
                    {blankOptions.map((bp) => (
                      <option key={bp.id} value={bp.id}>
                        {bp.name}
                      </option>
                    ))}
                  </select>
                </label>

                <input
                  ref={backFileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={handleBackFileSelect}
                  style={{ display: "none" }}
                />

                <div
                  style={{
                    marginTop: 12,
                    padding: 12,
                    border: "1px solid #e5e7eb",
                    borderRadius: 8,
                    background: "#f8fafc",
                    display: "grid",
                    gap: 8,
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: "#111827" }}>
                    Vùng in hai mặt
                  </div>
                  <div style={{ fontSize: 12, color: "#475569", lineHeight: 1.45 }}>
                    {frontEnabled && backEnabled
                      ? "In 2 mặt (Trước + Sau) - Phụ phí mặt thứ 2: +50.000 ₫"
                      : frontEnabled
                        ? "In 1 mặt (Mặt trước) - Mặt sau để trơn"
                        : backEnabled
                          ? "In 1 mặt (Mặt sau) - Mặt trước để trơn"
                          : "Chưa chọn mặt in nào"}
                  </div>
                  {mockupSide === "Mặt trước" ? (
                    <button
                      type="button"
                      className="outline"
                      style={{ height: 34, fontSize: 12.5, padding: "0 10px" }}
                      onClick={() => setFrontEnabled((v) => !v)}
                    >
                      {frontEnabled ? "Để trơn mặt trước" : "Đặt hình lên mặt trước"}
                    </button>
                  ) : !backEnabled ? (
                    <div style={{ display: "grid", gap: 6 }}>
                      <button
                        type="button"
                        className="outline"
                        style={{ height: 34, fontSize: 12.5, padding: "0 10px" }}
                        onClick={() => setBackEnabled(true)}
                      >
                        Dùng ảnh mặt trước
                      </button>
                      <button
                        type="button"
                        className="outline"
                        style={{ height: 34, fontSize: 12.5, padding: "0 10px" }}
                        onClick={() => backFileInputRef.current?.click()}
                      >
                        Tải ảnh riêng mặt sau
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: "grid", gap: 6 }}>
                      <button
                        type="button"
                        className="outline"
                        style={{ height: 34, fontSize: 12.5, padding: "0 10px" }}
                        onClick={() => backFileInputRef.current?.click()}
                      >
                        Đổi ảnh mặt sau
                      </button>
                      <button
                        type="button"
                        className="outline"
                        style={{ height: 34, fontSize: 12.5, padding: "0 10px" }}
                        onClick={() => {
                          setBackEnabled(false);
                          setBackPreviewSrc(null);
                        }}
                      >
                        Để trơn mặt sau
                      </button>
                    </div>
                  )}
                </div>

                <div className="tc-selling-colors-block">
                  <span>Màu phôi bán ra ({sellingColors.length} màu đã chọn)</span>
                  <div className="tc-pr-swatch-circles">
                    {COLOR_SWATCHES.map((c) => {
                      const enabled = sellingColors.includes(c.hex);
                      return (
                        <button
                          key={c.hex}
                          type="button"
                          title={`${c.name} (${enabled ? "Đang bật" : "Đang tắt"})`}
                          className={`tc-pr-circle-swatch ${enabled ? "enabled" : ""} ${
                            activePreviewColor === c.hex ? "previewing" : ""
                          }`}
                          style={{
                            backgroundColor: c.hex,
                            color:
                              c.hex.toUpperCase() === "#F8FAFC" || c.hex.toUpperCase() === "#FFFFFF"
                                ? "#111827"
                                : "#ffffff",
                          }}
                          onClick={() => toggleSellingColor(c.hex)}
                        >
                          {enabled && <Icon name="check" size={12} />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {(mockupSide === "Mặt trước" ? frontEnabled : backEnabled) && (
                  <div
                    className="tc-sliders-box"
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 10,
                    }}
                  >
                    <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                      <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span>Dịch X</span>
                        <b>{offsetX} px</b>
                      </span>
                      <input
                        type="range"
                        min={-40}
                        max={40}
                        value={offsetX}
                        onChange={(e) => setOffsetX(Number(e.target.value))}
                      />
                    </label>
                    <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                      <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span>Dịch Y</span>
                        <b>{offsetY} px</b>
                      </span>
                      <input
                        type="range"
                        min={-40}
                        max={40}
                        value={offsetY}
                        onChange={(e) => setOffsetY(Number(e.target.value))}
                      />
                    </label>
                    <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                      <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span>Tỉ lệ</span>
                        <b>{scale}%</b>
                      </span>
                      <input
                        type="range"
                        min={60}
                        max={130}
                        value={scale}
                        onChange={(e) => setScale(Number(e.target.value))}
                      />
                    </label>
                    <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
                      <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span>Góc xoay</span>
                        <b>{rotationDeg}°</b>
                      </span>
                      <input
                        type="range"
                        min={-15}
                        max={15}
                        value={rotationDeg}
                        onChange={(e) => setRotationDeg(Number(e.target.value))}
                      />
                    </label>
                  </div>
                )}
              </aside>
            </div>

            <div className="tc-pr-bottom-bar">
              {editorPreviewMode === "2d" ? (
                <div className="tc-pr-zoom-pill">
                  <button type="button" onClick={() => setScale((s) => Math.max(60, s - 10))}>
                    −
                  </button>
                  <span>{scale}%</span>
                  <button type="button" onClick={() => setScale((s) => Math.min(130, s + 10))}>
                    +
                  </button>
                </div>
              ) : (
                <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>
                  Xem trước 3D theo phôi áo đã chọn
                </span>
              )}
              <div style={{ display: "flex", gap: 10 }}>
                <button
                  type="button"
                  className="outline"
                  onClick={() => {
                    setActive("Tải mẫu mới");
                    setWizardStep(1);
                  }}
                >
                  Quay lại Bước 1
                </button>
                <button
                  type="button"
                  className="tc-pr-save-btn"
                  disabled={savingMockup || uploadingFile}
                  onClick={handleSaveMockupStep2}
                >
                  {savingMockup ? "Đang lưu Mockup..." : "Lưu sản phẩm & Tiếp tục →"}
                </button>
              </div>
            </div>
          </div>
        )}

        {activeStep === 3 && (
          <section className="designer-panel tc-wizard-card">
            <div className="form-section-title">
              <span>03</span>
              <div>
                <h2>Thông tin sản phẩm, Giá bán &amp; Khai báo bản quyền</h2>
                <p>Hoàn tất thông tin hiển thị tại Cửa hàng và gửi đội ngũ kiểm duyệt bản quyền.</p>
              </div>
            </div>

            <div className="form-grid" style={{ marginTop: "14px" }}>
              <label className="full">
                Tên thiết kế *
                <input
                  value={designName}
                  onChange={(e) => setDesignName(e.target.value)}
                  placeholder="Ví dụ: Phố Đêm Sài Gòn"
                />
              </label>
              <label>
                Danh mục *
                <select
                  value={designCategory}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setDesignCategory(nextName);
                    const matched = meta?.categories.find((c) => c.name === nextName);
                    if (matched) setSelectedCategoryId(matched.category_id);
                  }}
                >
                  {(meta?.categories.map((c) => c.name) || [
                    "Nghệ thuật Việt",
                    "Bộ sưu tập Đô thị",
                    "Đồ họa tối giản",
                    "Văn hóa Gen Z",
                    "Cảm hứng Hoài cổ",
                    "Thiên nhiên",
                  ]).map((catName) => (
                    <option key={catName} value={catName}>
                      {catName}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Giá bán đề xuất (VNĐ) *
                <input
                  type="number"
                  min={250000}
                  step={10000}
                  value={basePrice}
                  onChange={(e) => setBasePrice(Number(e.target.value))}
                />
              </label>
              <div
                className="full"
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                  gap: 10,
                  padding: "12px 14px",
                  background: "#f0fdfa",
                  border: "1px solid #99f6e4",
                  borderRadius: 8,
                  fontSize: 13,
                }}
              >
                <div>
                  <small style={{ display: "block", color: "#475569" }}>Giá bán đề xuất</small>
                  <b>{formatPrice(basePrice || 0)}</b>
                </div>
                <div>
                  <small style={{ display: "block", color: "#475569" }}>Hoa hồng tác giả (15%)</small>
                  <b style={{ color: "#007d80" }}>{formatPrice(Math.round((basePrice || 0) * 0.15))} / áo</b>
                </div>
                <div>
                  <small style={{ display: "block", color: "#475569" }}>Ước tính khi bán 10 áo</small>
                  <b>{formatPrice(Math.round((basePrice || 0) * 0.15) * 10)}</b>
                </div>
              </div>
              <label className="full">
                Từ khóa tìm kiếm
                <input
                  value={designTags}
                  onChange={(e) => setDesignTags(e.target.value)}
                  placeholder="đường phố, sài gòn, tối giản..."
                />
              </label>
              <label className="full">
                Mô tả câu chuyện thiết kế *
                <textarea
                  value={designDescription}
                  onChange={(e) => setDesignDescription(e.target.value)}
                  placeholder="Chia sẻ nguồn cảm hứng của tác phẩm..."
                />
              </label>
              <label className="full">
                Khai báo bản quyền sử dụng *
                <select value={designLicense} onChange={(e) => setDesignLicense(e.target.value)}>
                  <option>Tôi là tác giả và sở hữu toàn bộ bản quyền</option>
                  <option>Tôi có giấy phép thương mại hợp lệ</option>
                  <option>Tác phẩm thuộc phạm vi công cộng</option>
                </select>
              </label>
            </div>

            <button
              type="button"
              className="license-upload"
              style={{ marginTop: "14px" }}
              onClick={() => setLicenseUploaded(true)}
            >
              <Icon name={licenseUploaded ? "check" : "upload"} size={18} />
              <span>
                <b>
                  {licenseUploaded
                    ? "ban-quyen-thiet-ke.pdf"
                    : "Tải lên tài liệu chứng minh bản quyền (nếu có)"}
                </b>
                <small>
                  {licenseUploaded ? "Đã đính kèm hồ sơ" : "PDF, JPG hoặc PNG - Tối đa 10 MB"}
                </small>
              </span>
            </button>

            <div className="tc-wizard-footer">
              <button className="outline" onClick={() => setWizardStep(2)}>
                Quay lại Mockup 2D
              </button>
              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                <button className="outline" onClick={() => saveOrSubmitDesign("Bản nháp")}>
                  Lưu nháp (Bản nháp)
                </button>
                <button className="add-main" onClick={() => {
                  setStepError("");
                  setConfirmSubmitOpen(true);
                }}>
                  Gửi kiểm duyệt (Chờ duyệt) <Icon name="arrow" />
                </button>
              </div>
            </div>
          </section>
        )}

        <Modal open={confirmSubmitOpen} onClose={() => setConfirmSubmitOpen(false)}>
          <span className="review-dialog-icon">
            <Icon name="check" size={26} />
          </span>
          <p>Xác nhận gửi kiểm duyệt</p>
          <h2>{designName.trim() || "Artwork mới"}</h2>
          <ul>
            <li>
              <Icon name="check" size={15} /> Đạt 5/5 tiêu chí kỹ thuật tệp in (≥ 300 DPI)
            </li>
            <li>
              <Icon name="check" size={15} /> Mockup {currentBlankName} - {sellingColors.length} màu bán ra
            </li>
            <li>
              <Icon name="check" size={15} /> Giá bán đề xuất: {formatPrice(basePrice)}
            </li>
          </ul>
          {stepError && <div role="alert" className="tc-alert-banner danger">{stepError}</div>}
          <div className="review-dialog-actions">
            <button className="outline" onClick={() => setConfirmSubmitOpen(false)}>
              Kiểm tra lại
            </button>
            <button
              className="add-main"
              disabled={submittingDesign}
              onClick={() => saveOrSubmitDesign("Chờ duyệt")}
            >
              {submittingDesign ? "Đang gửi..." : "Xác nhận gửi duyệt"}
            </button>
          </div>
        </Modal>
      </DashboardShell>
    );
  }

  if (active === "Trạng thái duyệt") {
    const attentionList = myItems.filter((item) => item.status !== "Bản nháp");
    return (
      <DashboardShell
        role="designer"
        active={active}
        setActive={setActive}
        displayName={authUserName}
        onOpenArtistShop={
          onOpenArtistShop ? () => onOpenArtistShop(authUserName || "DrMonekers") : undefined
        }
      >
        {pageHead(
          "Trung tâm kiểm duyệt",
          "Theo dõi kết quả xét duyệt & Hậu kiểm bản quyền",
          "Cập nhật trực tiếp trạng thái Chờ duyệt, Đang kiểm duyệt, Từ chối và Đã gỡ (Vi phạm bản quyền).",
        )}
        <section className="designer-panel review-list">
          {attentionList.slice((approvalPage - 1) * 8, approvalPage * 8).map((item) => (
            <article
              className={`review-card ${
                item.status === "Từ chối" || item.status === "Đã gỡ (SHTT)" ? "rejected" : ""
              }`}
              key={item.apiDesignId || item.id}
            >
              <img src={item.image} alt={item.name} />
              <div className="review-card-main">
                <div>
                  <i className={`tc-status-badge ${designStatusClass(item.status)}`}>
                    {displayDesignStatus(item.status)}
                  </i>
                  <small>
                    Phiên bản v{item.versionNo || 1} - {item.date}
                  </small>
                </div>
                <h3>{item.name}</h3>
                <p>
                  {item.category} - {formatPrice(item.basePrice || 329000)}
                </p>
                {item.reason && (
                  <blockquote>
                    <Icon name="alert" size={17} />
                    <span>
                      <b>
                        {item.status === "Đã gỡ (SHTT)"
                          ? "Thông báo gỡ vi phạm bản quyền"
                          : `Lý do từ chối (${humanizeStatusOrEnum(item.reasonCode || "REVIEW")})`}
                      </b>
                      {item.reason}
                    </span>
                  </blockquote>
                )}
              </div>
              <div className="review-actions">
                {item.status === "Từ chối" ? (
                  <button
                    className="add-main compact"
                    onClick={() => startResubmitFromRejected(item)}
                  >
                    Chỉnh sửa & Gửi phiên bản mới
                  </button>
                ) : item.status === "Đã gỡ (SHTT)" ? (
                  <span className="tc-status-badge status-fail">Đã ẩn khỏi cửa hàng</span>
                ) : (
                  <span className="review-time" style={{ fontSize: 12.5, color: "var(--color-text-secondary)" }}>
                    Phiên bản v{item.versionNo || 1}
                  </span>
                )}
              </div>
            </article>
          ))}
          <PaginationBar
            page={approvalPage}
            totalItems={attentionList.length}
            pageSize={8}
            onPageChange={setApprovalPage}
            itemLabel="hồ sơ duyệt"
          />
        </section>
      </DashboardShell>
    );
  }

  if (active === "Thu nhập tác giả") {
    const sum = earnings?.summary;
    const formatLedgerNote = (rawNote?: string | null, entryType?: string) => {
      if (!rawNote) return humanizeStatusOrEnum(entryType);
      return rawNote
        .replace(/Hoa hồng (?:Designer|thiết kế) giữ Escrow T\+7(?:\s*ngày)?/gi, "Hoa hồng thiết kế (15%) - Chờ hết hạn đổi trả 7 ngày")
        .replace(/Escrow T\+7(?:\s*ngày)?/gi, "Chờ đối soát 7 ngày");
    };
    return (
      <DashboardShell
        role="designer"
        active={active}
        setActive={setActive}
        displayName={authUserName}
        onOpenArtistShop={
          onOpenArtistShop ? () => onOpenArtistShop(authUserName || "DrMonekers") : undefined
        }
      >
        {pageHead(
          "Thu nhập tác giả (Đối soát sau 7 ngày)",
          "Thu nhập Tác giả & Lịch sử Chi trả",
          "Hoa hồng 15% mỗi áo bán ra được tạm giữ 7 ngày sau khi giao thành công (tránh hoàn/đổi trả), sau đó mở khóa chi trả vào ngày 15 hàng tháng (tối thiểu 200.000 ₫).",
        )}

        <div className="metric-grid" style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
          <div>
            <span>Tiền chờ đối soát (7 ngày)</span>
            <b>{formatPrice(sum?.onHoldAmount || 0)}</b>
            <small>Hoa hồng 15% tạm giữ 7 ngày sau khi giao để đảm bảo không phát sinh đổi/trả.</small>
          </div>
          <div className="accent">
            <span>Số dư có thể rút</span>
            <b>{formatPrice(sum?.availableAmount || 0)}</b>
            <small>Tự động chuyển khoản ngày 15 hàng tháng khi đạt tối thiểu {formatPrice(sum?.minThreshold || 200000)}.</small>
          </div>
          <div>
            <span>Tổng đã thanh toán</span>
            <b>{formatPrice(sum?.settledAmount || 0)}</b>
            <small>Đã chuyển về tài khoản ngân hàng - {sum?.totalUnitsSold || 0} áo đã bán.</small>
          </div>
          <div>
            <span>Khấu trừ hoàn / vi phạm</span>
            <b style={{ color: (sum?.clawbackAmount || 0) > 0 ? "var(--color-danger)" : "var(--color-text)" }}>
              {(sum?.clawbackAmount || 0) > 0 ? `−${formatPrice(sum?.clawbackAmount || 0)}` : formatPrice(0)}
            </b>
            <small>Chỉ phát sinh nếu đơn hàng bị hoàn tiền do vi phạm bản quyền.</small>
          </div>
        </div>

        <section className="designer-panel" style={{ marginTop: 18 }}>
          <div className="panel-head">
            <div>
              <p>Sổ cái hoa hồng</p>
              <h2>Chi tiết ghi nhận theo đơn hàng ({earnings?.ledgerEntries.length || 0})</h2>
            </div>
          </div>
          {(earnings?.ledgerEntries || []).length === 0 ? (
            <p style={{ color: "var(--color-text-secondary)", fontSize: 13 }}>
              Chưa phát sinh bút toán hoa hồng nào trên tài khoản này. Khi đơn hàng chứa mẫu của bạn được giao thành công, hoa hồng sẽ hiển thị tại đây.
            </p>
          ) : (
            <div className="admin-table-wrap">
              <div className="admin-order-row admin-table-head" style={{ gridTemplateColumns: "140px 1.4fr 130px 160px 130px", minWidth: 700 }}>
                <span>Mã đơn</span>
                <span>Nội dung</span>
                <span>Số tiền</span>
                <span>Trạng thái</span>
                <span>Ngày mở khóa</span>
              </div>
              {earnings!.ledgerEntries.slice((earningsPage - 1) * 10, earningsPage * 10).map((row) => (
                <div key={row.ledger_entry_id} className="admin-order-row" style={{ gridTemplateColumns: "140px 1.4fr 130px 160px 130px", minWidth: 700 }}>
                  <b title={row.order_code}>{shortId(row.order_code, 14)}</b>
                  <span>{formatLedgerNote(row.note, row.entry_type)}</span>
                  <b>
                    {row.direction === "DEBIT" ? "−" : "+"}
                    {formatPrice(Number(row.amount))}
                  </b>
                  <i className={`p3-badge ${row.settlement_status === "SETTLED" ? "packed" : row.settlement_status === "AVAILABLE" ? "info" : "warning"}`}>
                    {humanizeStatusOrEnum(row.settlement_status)}
                  </i>
                  <small>{row.hold_until ? new Date(row.hold_until).toLocaleDateString("vi-VN") : "—"}</small>
                </div>
              ))}
            </div>
          )}
          <PaginationBar
            page={earningsPage}
            totalItems={earnings?.ledgerEntries.length || 0}
            pageSize={10}
            onPageChange={setEarningsPage}
            itemLabel="bút toán"
          />
        </section>
      </DashboardShell>
    );
  }

  const totalRoyaltyEarned =
    (earnings?.summary.onHoldAmount || 0) +
    (earnings?.summary.availableAmount || 0) +
    (earnings?.summary.settledAmount || 0);

  return (
    <DashboardShell
      role="designer"
      active={active}
      setActive={setActive}
      displayName={authUserName}
      onOpenArtistShop={
        onOpenArtistShop ? () => onOpenArtistShop(authUserName || "DrMonekers") : undefined
      }
    >
      <div className="dash-head">
        <div>
          <p>Xin chào, {authUserName || "Nhà thiết kế"}</p>
          <h1>Không gian sáng tạo Designer</h1>
          <span>Tổng quan bộ sưu tập theo 6 trạng thái chuẩn trên TeeCraft.</span>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          {onOpenArtistShop && (
            <button
              type="button"
              className="outline"
              onClick={() => onOpenArtistShop(authUserName || "DrMonekers")}
            >
              Xem gian hàng tác giả ↗
            </button>
          )}
          <button className="primary dark" onClick={() => startNewUpload(1)}>
            <Icon name="plus" /> Tải mẫu mới
          </button>
        </div>
      </div>

      <div className="tc-designer-flow-strip">
        <b>Quy trình đưa mẫu mới lên sàn:</b>
        <span>1. Tải file &amp; ghép phôi áo →</span>
        <span>2. Gửi kiểm duyệt bản quyền →</span>
        <span>3. Tự động mở bán trên Cửa hàng &amp; Gian hàng tác giả của bạn</span>
      </div>

      <div className="tc-designer-kpi-6">
        {DESIGN_STATUSES.map((st) => (
          <button
            key={st}
            className="tc-kpi-status-card"
            onClick={() => {
              setStatusFilter(st);
              setActive("Thư viện mẫu");
            }}
          >
            <i className={`tc-status-badge ${designStatusClass(st)}`}>{displayDesignStatus(st)}</i>
            <b>{String(countByStatus(st)).padStart(2, "0")}</b>
            <small>Xem danh sách →</small>
          </button>
        ))}
      </div>

      <div className="dashboard-grid" style={{ marginTop: "20px" }}>
        <section className="panel">
          <div className="panel-head">
            <div>
              <p>Cập nhật gần nhất</p>
              <h2>Mẫu thiết kế của bạn</h2>
            </div>
            <button onClick={() => setActive("Thư viện mẫu")}>Xem tất cả</button>
          </div>
          <div className="design-list">
            {myItems.slice(0, 5).map((x) => (
              <div key={x.apiDesignId || x.id}>
                <img src={x.image} alt={x.name} />
                <span>
                  <b>
                    {x.name} <small style={{ fontWeight: 500 }}>v{x.versionNo || 1}</small>
                  </b>
                  <small>Cập nhật {x.date}</small>
                </span>
                <i className={`tc-status-badge ${designStatusClass(x.status)}`}>{displayDesignStatus(x.status)}</i>
                <button onClick={() => setActive("Thư viện mẫu")}>•••</button>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <p>Thống kê cửa hàng</p>
              <h2>Hiệu suất &amp; Hoa hồng</h2>
            </div>
            <button onClick={() => setActive("Thu nhập tác giả")}>Chi tiết sổ cái</button>
          </div>
          <div className="chart">
            <div className="chart-bars">
              {[35, 58, 42, 72, 54, 82, 66, 90, 76, 96].map((h, i) => (
                <i key={i} style={{ height: `${h}%` }} />
              ))}
            </div>
            <div className="chart-total">
              <span>Tổng hoa hồng ghi nhận ({earnings?.summary.totalUnitsSold || 0} áo đã bán)</span>
              <b>{backendOnline ? formatPrice(totalRoyaltyEarned) : "38.420.000 ₫"}</b>
              <small>
                Khả dụng: {formatPrice(earnings?.summary.availableAmount || 0)} | Đang giữ 7 ngày:{" "}
                {formatPrice(earnings?.summary.onHoldAmount || 0)}
              </small>
            </div>
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}
