import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, Dispatch, SetStateAction } from "react";
import { DESIGN_STATUSES, type DesignItem, type DesignStatus } from "../../../domain/design";
import { designStatusClass } from "../../../domain/status";
import { COLOR_SWATCHES, formatPrice, photos } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { Modal } from "../../../components/ui/Modal";
import { DashboardShell } from "../../../components/layout/DashboardShell";
import { MockupCanvas } from "../../../components/commerce/MockupCanvas";
import {
  type ApiDesignerEarnings,
  type ApiDesignerMeta,
  ApiClientError,
  fetchDesignerDesignsApi,
  fetchDesignerEarningsApi,
  fetchDesignerMetaApi,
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
}: {
  items: DesignItem[];
  setItems: Dispatch<SetStateAction<DesignItem[]>>;
  demoMode?: boolean;
  backendOnline?: boolean;
  authUserName?: string;
}) {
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
  const [uploadingFile, setUploadingFile] = useState(false);
  const [savingMockup, setSavingMockup] = useState(false);
  const [submittingDesign, setSubmittingDesign] = useState(false);
  const [stepError, setStepError] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"Tất cả" | DesignStatus>("Tất cả");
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
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(-6);
  const [scale, setScale] = useState(100);
  const [rotationDeg, setRotationDeg] = useState(0);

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
      if (metaRes.blankProducts.length > 0) {
        setSelectedBlankId((prev) =>
          metaRes.blankProducts.some((b) => b.blank_product_id === prev)
            ? prev
            : metaRes.blankProducts[0].blank_product_id,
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
    backendOnline && liveDesigns !== null ? liveDesigns : getDesignsForOwner(items, "Linh Nguyễn");

  const filteredItems = myItems.filter(
    (item) =>
      (item.name.toLowerCase().includes(query.toLowerCase()) ||
        (item.tags || []).some((t) => t.toLowerCase().includes(query.toLowerCase()))) &&
      (statusFilter === "Tất cả" || item.status === statusFilter),
  );

  const blankOptions =
    meta && meta.blankProducts.length > 0
      ? meta.blankProducts.map((b) => ({ id: b.blank_product_id, name: b.name }))
      : FALLBACK_BLANKS;

  const currentBlankName =
    blankOptions.find((b) => b.id === selectedBlankId)?.name || blankOptions[0]?.name || "";

  const currentCheck = FILE_PRESETS[filePreset];
  const isFileValid = backendOnline
    ? Boolean(uploadedFileStats && !uploadApiError)
    : fileUploaded &&
      currentCheck.formatOk &&
      currentCheck.sizeOk &&
      currentCheck.dimOk &&
      currentCheck.dpiOk &&
      currentCheck.dupOk;

  const startNewUpload = (step: 1 | 2 | 3 = 1) => {
    setEditingDesignId(null);
    setEditingApiDesignId(null);
    setUploadedApiDesignId(null);
    setUploadedFileStats(null);
    setSelectedRealFile(null);
    setRealPreviewSrc(null);
    setUploadApiError("");
    setStepError("");
    setDesignName("");
    setDesignDescription("");
    setDesignTags("nghệ thuật việt, đường phố");
    setBasePrice(329000);
    setFilePreset("valid");
    setFileUploaded(!backendOnline);
    setWizardStep(step);
    setWizardNotice("");
    setActive(step === 2 ? "Mockup 2D" : "Tải mẫu mới");
  };

  const startResubmitFromRejected = (item: DesignItem) => {
    setEditingDesignId(item.id);
    setEditingApiDesignId(item.apiDesignId || null);
    setUploadedApiDesignId(item.apiDesignId || null);
    setUploadedFileStats(null);
    setSelectedRealFile(null);
    setRealPreviewSrc(item.image || null);
    setUploadApiError("");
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
    setFileUploaded(false);
    setWizardStep(1);
    setWizardNotice(`Đang tạo phiên bản v${(item.versionNo || 1) + 1} cho "${item.name}"`);
    setActive("Tải mẫu mới");
  };

  const handleRealFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedRealFile(file);
    setFileUploaded(true);
    setUploadApiError("");
    setUploadedFileStats(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setRealPreviewSrc(reader.result);
    };
    reader.readAsDataURL(file);
    if (!designName.trim()) {
      const cleanTitle = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ");
      setDesignName(cleanTitle || "Thiết kế mới");
    }
  };

  const uploadAndValidateStep1 = async () => {
    setUploadApiError("");
    setStepError("");
    if (!backendOnline) {
      setActive("Tải mẫu mới");
      setWizardStep(2);
      return;
    }

    if (!selectedRealFile) {
      setUploadApiError("Vui lòng chọn tệp PNG hoặc SVG từ máy tính trước khi tải lên.");
      return;
    }
    const catId = selectedCategoryId || meta?.categories[0]?.category_id;
    if (!catId) {
      setUploadApiError("Không tìm thấy danh mục hệ thống. Vui lòng tải lại trang.");
      return;
    }

    setUploadingFile(true);
    try {
      const fd = new FormData();
      fd.append("file", selectedRealFile);
      fd.append("title", designName.trim() || selectedRealFile.name.replace(/\.[^.]+$/, ""));
      fd.append("categoryId", catId);
      fd.append("license", designLicense);
      if (designDescription.trim()) fd.append("description", designDescription.trim());
      if (designTags.trim()) fd.append("tags", designTags.trim());
      if (editingApiDesignId) fd.append("designId", editingApiDesignId);

      const res = await uploadDesignerArtworkApi(fd);
      setUploadedApiDesignId(res.designId);
      setUploadedFileStats({
        fileName: selectedRealFile.name,
        sizeMb: (selectedRealFile.size / (1024 * 1024)).toFixed(2),
        format: res.format,
        widthPx: res.widthPx,
        heightPx: res.heightPx,
        dpi: res.dpi,
        signedPreviewUrl: res.signedPreviewUrl,
      });
      await refreshDesignerData();
    } catch (err) {
      setUploadedFileStats(null);
      setUploadApiError(
        err instanceof ApiClientError
          ? err.message
          : "Tệp thiết kế không đạt tiêu chuẩn kiểm tra kỹ thuật.",
      );
    } finally {
      setUploadingFile(false);
    }
  };

  const handleSaveMockupStep2 = async () => {
    setStepError("");
    if (backendOnline && uploadedApiDesignId) {
      setSavingMockup(true);
      try {
        const swatchName =
          COLOR_SWATCHES.find((c) => c.hex === activePreviewColor)?.name || "Đen Classic";
        await saveDesignerMockupApi(uploadedApiDesignId, {
          blankProductId: selectedBlankId,
          placement: mockupSide === "Mặt sau" ? "BACK" : "FRONT",
          color: swatchName,
          scale: Number((scale / 100).toFixed(2)),
          offsetX,
          offsetY,
          rotationDeg,
          isPrimary: true,
        });
      } catch (err) {
        setStepError(
          err instanceof ApiClientError ? err.message : "Không thể lưu cấu hình mockup 2D.",
        );
        setSavingMockup(false);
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
      const targetDesignId = uploadedApiDesignId || editingApiDesignId;
      if (!targetDesignId) {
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
        setConfirmSubmitOpen(false);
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
            submitted: targetStatus === "Chờ duyệt" ? `${formattedDate} · Vừa gửi` : design.submitted,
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
            proof: licenseUploaded ? "license-commercial.pdf · 1,8 MB" : design.proof,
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
        submitted: targetStatus === "Chờ duyệt" ? `${formattedDate} · Vừa gửi` : undefined,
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
        designer: authUserName || "Linh Nguyễn",
        license: designLicense,
        proof: licenseUploaded ? "license-commercial.pdf · 1,8 MB" : "Tự khai báo bản quyền gốc",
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
      <DashboardShell role="designer" active={active} setActive={setActive} displayName={authUserName}>
        {pageHead(
          "Kho sáng tạo",
          "Thư viện mẫu thiết kế",
          "Lọc theo 6 trạng thái chuẩn, xem lịch sử phiên bản và xử lý phản hồi kiểm duyệt.",
        )}

        {signedPreviewLink && (
          <div className="p3-signed-bar" style={{ background: "var(--brand-primary-soft)", borderColor: "var(--brand-primary)", marginBottom: 14 }}>
            <span>
              <Icon name="lock" size={14} /> Liên kết MinIO 15 phút cho <b>{signedPreviewLink.title}</b>:{" "}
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
              onClick={() => setStatusFilter("Tất cả")}
            >
              Tất cả ({myItems.length})
            </button>
            {DESIGN_STATUSES.map((st) => (
              <button
                key={st}
                className={statusFilter === st ? "active" : ""}
                onClick={() => setStatusFilter(st)}
              >
                {st} ({countByStatus(st)})
              </button>
            ))}
          </div>

          <div className="library-tools" style={{ marginTop: "14px" }}>
            <label className="designer-search">
              <Icon name="search" size={17} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Tìm theo tên thiết kế hoặc tag..."
              />
            </label>
          </div>

          <div className="tc-library-cards">
            {filteredItems.map((item) => (
              <article className="tc-design-library-card" key={item.apiDesignId || item.id}>
                <img src={item.image} alt={item.name} />
                <div className="tc-design-library-main">
                  <div className="tc-design-library-top">
                    <i className={`tc-status-badge ${designStatusClass(item.status)}`}>
                      {item.status}
                    </i>
                    <span className="tc-version-pill">Phiên bản v{item.versionNo || 1}</span>
                    <small>{item.date}</small>
                  </div>
                  <h3>{item.name}</h3>
                  <p>
                    {item.category} · Giá bán đề xuất:{" "}
                    <b>{formatPrice(item.basePrice || 329000)}</b>
                    {typeof item.sales === "number" && ` · Đã bán ${item.sales}`}
                  </p>

                  {item.status === "Từ chối" && item.reason && (
                    <div className="tc-alert-banner danger" style={{ marginTop: "10px" }}>
                      <Icon name="alert" size={16} />
                      <div>
                        <b>Lý do từ chối ({item.reasonCode || "REVIEW"})</b>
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
                  <button className="outline" onClick={() => setVersionModalDesign(item)}>
                    Lịch sử phiên bản ({item.versions?.length || 1})
                  </button>
                  {backendOnline && item.apiDesignId && (
                    <button className="outline" onClick={() => openOriginalSignedUrl(item)}>
                      <Icon name="lock" size={14} /> Xem file gốc (15p)
                    </button>
                  )}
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
                </div>
              </article>
            ))}
            {!filteredItems.length && (
              <div className="empty-state">Không tìm thấy thiết kế phù hợp với bộ lọc.</div>
            )}
          </div>
        </section>

        <Modal open={Boolean(versionModalDesign)} onClose={() => setVersionModalDesign(null)}>
          <p className="page-kicker">Phiên bản bất biến</p>
          <h2>Lịch sử phiên bản · {versionModalDesign?.name}</h2>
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
                    {ver.resolution} · {ver.dpi} DPI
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
      <DashboardShell role="designer" active={active} setActive={setActive} displayName={authUserName}>
        <div className="dash-head designer-page-head">
          <div>
            <p>{wizardNotice || "Quy trình tạo mẫu 3 bước"}</p>
            <h1>Upload Wizard & Mockup 2D</h1>
            <span>
              Tải tệp thiết kế lên MinIO Private Bucket, kiểm tra 5 tiêu chí kỹ thuật, ghép lên 9 dòng phôi áo và gửi duyệt.
            </span>
          </div>
          <button className="outline" onClick={() => saveOrSubmitDesign("Bản nháp")}>
            Lưu nháp (Bản nháp)
          </button>
        </div>

        <div className="tc-wizard-stepper">
          {(
            [
              [1, "Bước 1 · Tải file & Kiểm tra tự động"],
              [2, "Bước 2 · Ghép Mockup 2D trên phôi áo"],
              [3, "Bước 3 · Nhập thông tin & Gửi duyệt"],
            ] as const
          ).map(([num, label]) => (
            <button
              key={num}
              className={activeStep === num ? "active" : activeStep > num ? "done" : ""}
              onClick={() => {
                if (num === 1 || isFileValid) {
                  setActive("Tải mẫu mới");
                  setWizardStep(num);
                }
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
              type="file"
              accept=".png,.svg,image/png,image/svg+xml"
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
                  ? `${uploadedFileStats.format} · ${uploadedFileStats.widthPx}×${uploadedFileStats.heightPx} px · ${uploadedFileStats.dpi} DPI · ${uploadedFileStats.sizeMb} MB`
                  : selectedRealFile
                    ? `${(selectedRealFile.size / (1024 * 1024)).toFixed(2)} MB — Bấm "Kiểm tra & Tải lên MinIO" bên dưới`
                    : "Hỗ trợ PNG nền trong suốt hoặc SVG · Tối đa 20 MB · ≥ 2400×2400 px · ≥ 300 DPI"}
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
                    ? "Đang kiểm tra 5 tiêu chí & tải lên MinIO..."
                    : "Kiểm tra 5 tiêu chí & Tải lên MinIO"}
                </button>
              </div>
            )}

            <h3 style={{ marginTop: "20px", marginBottom: "10px", fontSize: "15px", fontWeight: 700 }}>
              Kết quả kiểm tra kỹ thuật tự động (5 tiêu chí)
            </h3>
            <div className="tc-validator-table">
              {(uploadedFileStats
                ? [
                    ["1. Định dạng tệp (PNG nền trong / SVG)", `${uploadedFileStats.format} đạt chuẩn`, true],
                    ["2. Dung lượng tệp (≤ 20 MB)", `${uploadedFileStats.sizeMb} MB (≤ 20 MB)`, true],
                    [
                      "3. Kích thước vùng in (≥ 2400 × 2400 px)",
                      `${uploadedFileStats.widthPx} × ${uploadedFileStats.heightPx} px`,
                      true,
                    ],
                    ["4. Độ phân giải in ấn (≥ 300 DPI)", `${uploadedFileStats.dpi} DPI`, true],
                    ["5. Kiểm tra trùng lặp SHA-256", "Không trùng lặp tệp gốc trên PostgreSQL", true],
                  ]
                : [
                    ["1. Định dạng tệp (PNG nền trong / SVG)", backendOnline ? "Chờ kiểm tra máy chủ" : currentCheck.formatLabel, !backendOnline && currentCheck.formatOk],
                    ["2. Dung lượng tệp (≤ 20 MB)", backendOnline ? "Chờ kiểm tra máy chủ" : currentCheck.sizeLabel, !backendOnline && currentCheck.sizeOk],
                    ["3. Kích thước vùng in (≥ 2400 × 2400 px)", backendOnline ? "Chờ kiểm tra máy chủ" : currentCheck.dimLabel, !backendOnline && currentCheck.dimOk],
                    ["4. Độ phân giải in ấn (≥ 300 DPI)", backendOnline ? "Chờ kiểm tra máy chủ" : currentCheck.dpiLabel, !backendOnline && currentCheck.dpiOk],
                    ["5. Kiểm tra trùng lặp tác phẩm", backendOnline ? "Chờ kiểm tra máy chủ" : currentCheck.dupLabel, !backendOnline && currentCheck.dupOk],
                  ]
              ).map(([criterion, detailText, ok]) => (
                <div className="tc-validator-row" key={criterion as string}>
                  <b>{criterion}</b>
                  <span>{detailText}</span>
                  <i className={`tc-status-badge ${ok ? "status-ok" : uploadApiError ? "status-fail" : "neutral"}`}>
                    {ok ? "Đạt chuẩn" : uploadApiError ? "Không đạt" : "Chưa kiểm tra"}
                  </i>
                </div>
              ))}
            </div>

            {(uploadApiError || (!backendOnline && currentCheck.summaryError)) && (
              <div className="tc-alert-banner danger" style={{ marginTop: "14px" }}>
                <Icon name="alert" size={18} />
                <div>
                  <b>Không thể chuyển sang Bước 2</b>
                  <p>{uploadApiError || currentCheck.summaryError}</p>
                </div>
              </div>
            )}

            <div className="tc-wizard-footer">
              <button className="outline" onClick={() => setActive("Thư viện mẫu")}>
                Quay lại thư viện
              </button>
              <button
                className="add-main"
                disabled={!isFileValid}
                onClick={() => {
                  setActive("Tải mẫu mới");
                  setWizardStep(2);
                }}
              >
                Tiếp tục: Ghép Mockup 2D <Icon name="arrow" />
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
                  <button
                    type="button"
                    className="outline"
                    style={{ padding: "5px 12px", fontSize: 12 }}
                    onClick={() => {
                      setOffsetX(0);
                      setOffsetY(-6);
                      setScale(100);
                      setRotationDeg(0);
                    }}
                  >
                    Căn giữa vùng in
                  </button>
                  <div className="tc-pr-mode-seg">
                    <button
                      type="button"
                      className={mockupSide === "Mặt trước" ? "active" : ""}
                      onClick={() => setMockupSide("Mặt trước")}
                    >
                      Chỉnh sửa
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOffsetX(0);
                        setOffsetY(-6);
                      }}
                    >
                      Xem trước
                    </button>
                  </div>
                </div>

                <div className="tc-pr-stage-center">
                  <MockupCanvas
                    shirtColor={activePreviewColor}
                    artworkSrc={realPreviewSrc || photos[2]}
                    artworkAlt="Xem trước artwork trên áo"
                    printSide={mockupSide}
                    offsetX={offsetX}
                    offsetY={offsetY}
                    scale={scale}
                    rotationDeg={rotationDeg}
                    showSafeZone
                  />
                </div>

                <div className="tc-pr-view-pills">
                  {(["Mặt trước", "Mặt sau"] as const).map((side) => (
                    <button
                      key={side}
                      type="button"
                      className={mockupSide === side ? "active" : ""}
                      onClick={() => setMockupSide(side)}
                    >
                      {side}
                    </button>
                  ))}
                </div>
              </section>

              <aside className="tc-pr-inspector">
                <div className="mockup-title">
                  <div>
                    <p>Cấu hình phôi &amp; vị trí in</p>
                    <span>Vùng in 35×45 cm · {mockupSide}</span>
                  </div>
                  <Icon name="edit" size={16} />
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
                          style={{ backgroundColor: c.hex }}
                          onClick={() => toggleSellingColor(c.hex)}
                        >
                          {enabled && <Icon name="check" size={12} />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="tc-sliders-box">
                  <label>
                    Dịch ngang (X): <b>{offsetX} px</b>
                    <input
                      type="range"
                      min={-40}
                      max={40}
                      value={offsetX}
                      onChange={(e) => setOffsetX(Number(e.target.value))}
                    />
                  </label>
                  <label>
                    Dịch dọc (Y): <b>{offsetY} px</b>
                    <input
                      type="range"
                      min={-40}
                      max={40}
                      value={offsetY}
                      onChange={(e) => setOffsetY(Number(e.target.value))}
                    />
                  </label>
                  <label>
                    Tỉ lệ hình in: <b>{scale}%</b>
                    <input
                      type="range"
                      min={60}
                      max={130}
                      value={scale}
                      onChange={(e) => setScale(Number(e.target.value))}
                    />
                  </label>
                  <label>
                    Góc xoay: <b>{rotationDeg}°</b>
                    <input
                      type="range"
                      min={-15}
                      max={15}
                      value={rotationDeg}
                      onChange={(e) => setRotationDeg(Number(e.target.value))}
                    />
                  </label>
                </div>
              </aside>
            </div>

            <div className="tc-pr-bottom-bar">
              <div className="tc-pr-zoom-pill">
                <button type="button" onClick={() => setScale((s) => Math.max(60, s - 10))}>
                  −
                </button>
                <span>{scale}%</span>
                <button type="button" onClick={() => setScale((s) => Math.min(130, s + 10))}>
                  +
                </button>
              </div>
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
                  disabled={savingMockup}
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
                <h2>Thông tin sản phẩm, Giá bán & Khai báo bản quyền</h2>
                <p>Hoàn tất thông tin hiển thị tại Storefront và gửi đội ngũ kiểm duyệt SHTT.</p>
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
                <select value={designCategory} onChange={(e) => setDesignCategory(e.target.value)}>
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
              <label className="full">
                Từ khóa tìm kiếm (Tags)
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
                  <option>Artwork thuộc phạm vi công cộng (CC0)</option>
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
                  {licenseUploaded ? "Đã đính kèm hồ sơ" : "PDF, JPG hoặc PNG · Tối đa 10 MB"}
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
                <button className="add-main" onClick={() => setConfirmSubmitOpen(true)}>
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
              <Icon name="check" size={15} /> Mockup {currentBlankName} · {sellingColors.length} màu bán ra
            </li>
            <li>
              <Icon name="check" size={15} /> Giá bán đề xuất: {formatPrice(basePrice)}
            </li>
          </ul>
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
      <DashboardShell role="designer" active={active} setActive={setActive} displayName={authUserName}>
        {pageHead(
          "Trung tâm kiểm duyệt",
          "Theo dõi kết quả xét duyệt & Hậu kiểm bản quyền",
          "Cập nhật trực tiếp trạng thái Chờ duyệt, Đang kiểm duyệt, Từ chối và Đã gỡ (SHTT).",
        )}
        <section className="designer-panel review-list">
          {attentionList.map((item) => (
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
                    {item.status}
                  </i>
                  <small>
                    Phiên bản v{item.versionNo || 1} · {item.date}
                  </small>
                </div>
                <h3>{item.name}</h3>
                <p>
                  {item.category} · {formatPrice(item.basePrice || 329000)}
                </p>
                {item.reason && (
                  <blockquote>
                    <Icon name="alert" size={17} />
                    <span>
                      <b>
                        {item.status === "Đã gỡ (SHTT)"
                          ? "Thông báo gỡ vi phạm bản quyền"
                          : `Lý do từ chối (${item.reasonCode || "REVIEW"})`}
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
                  <span className="review-time">
                    <Icon name="clock" size={16} /> {item.status}
                  </span>
                )}
              </div>
            </article>
          ))}
        </section>
      </DashboardShell>
    );
  }

  if (active === "Thu nhập tác giả") {
    const sum = earnings?.summary;
    return (
      <DashboardShell role="designer" active={active} setActive={setActive} displayName={authUserName}>
        {pageHead(
          "Dòng tiền bản quyền Printify / Escrow T+7",
          "Thu nhập Tác giả & Lịch sử Chi trả",
          "Theo dõi hoa hồng tạm giữ 7 ngày, số dư khả dụng và kỳ chi trả ngày 15 (tối thiểu 200.000đ).",
        )}

        <div className="metric-grid" style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
          <div>
            <span>Tạm giữ (Đối soát 7 ngày)</span>
            <b>{formatPrice(sum?.onHoldAmount || 0)}</b>
            <small>Giải ngân tự động sau T+7 ngày giao</small>
          </div>
          <div className="accent">
            <span>Khả dụng chi trả</span>
            <b>{formatPrice(sum?.availableAmount || 0)}</b>
            <small>Ngưỡng chuyển khoản: {formatPrice(sum?.minThreshold || 200000)}</small>
          </div>
          <div>
            <span>Đã chuyển khoản thành công</span>
            <b>{formatPrice(sum?.settledAmount || 0)}</b>
            <small>{sum?.totalUnitsSold || 0} áo đã bán thực tế</small>
          </div>
          <div>
            <span>Truy thu bản quyền</span>
            <b style={{ color: "var(--color-danger)" }}>−{formatPrice(sum?.clawbackAmount || 0)}</b>
            <small>Cấn trừ đơn vi phạm sau in (nếu có)</small>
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
              <div className="admin-order-row admin-table-head" style={{ gridTemplateColumns: "130px 1.2fr 120px 150px 160px" }}>
                <span>Mã đơn</span>
                <span>Nội dung</span>
                <span>Số tiền</span>
                <span>Trạng thái</span>
                <span>Mở khóa T+7</span>
              </div>
              {earnings!.ledgerEntries.map((row) => (
                <div key={row.ledger_entry_id} className="admin-order-row" style={{ gridTemplateColumns: "130px 1.2fr 120px 150px 160px" }}>
                  <b>{row.order_code}</b>
                  <span>{row.note || row.entry_type}</span>
                  <b>
                    {row.direction === "DEBIT" ? "−" : "+"}
                    {formatPrice(Number(row.amount))}
                  </b>
                  <i className={`p3-badge ${row.settlement_status === "SETTLED" ? "packed" : row.settlement_status === "AVAILABLE" ? "info" : "warning"}`}>
                    {row.settlement_status}
                  </i>
                  <small>{row.hold_until ? new Date(row.hold_until).toLocaleDateString("vi-VN") : "—"}</small>
                </div>
              ))}
            </div>
          )}
        </section>
      </DashboardShell>
    );
  }

  const totalRoyaltyEarned =
    (earnings?.summary.onHoldAmount || 0) +
    (earnings?.summary.availableAmount || 0) +
    (earnings?.summary.settledAmount || 0);

  return (
    <DashboardShell role="designer" active={active} setActive={setActive} displayName={authUserName}>
      <div className="dash-head">
        <div>
          <p>Chào {authUserName ? authUserName.split(" ").slice(-1)[0] : "bạn"}</p>
          <h1>Không gian sáng tạo Designer</h1>
          <span>Tổng quan bộ sưu tập theo 6 trạng thái chuẩn trên TeeCraft.</span>
        </div>
        <button className="primary dark" onClick={() => startNewUpload(1)}>
          <Icon name="plus" /> Tải mẫu mới
        </button>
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
            <i className={`tc-status-badge ${designStatusClass(st)}`}>{st}</i>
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
                    {x.name} <small style={{ fontWeight: 500 }}>· v{x.versionNo || 1}</small>
                  </b>
                  <small>Cập nhật {x.date}</small>
                </span>
                <i className={`tc-status-badge ${designStatusClass(x.status)}`}>{x.status}</i>
                <button onClick={() => setActive("Thư viện mẫu")}>•••</button>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <p>Thống kê thực tế từ PostgreSQL</p>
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
                Khả dụng: {formatPrice(earnings?.summary.availableAmount || 0)} · Tạm giữ T+7:{" "}
                {formatPrice(earnings?.summary.onHoldAmount || 0)}
              </small>
            </div>
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}
