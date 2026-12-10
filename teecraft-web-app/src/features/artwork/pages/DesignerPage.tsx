import { useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { DESIGN_STATUSES, type DesignItem, type DesignStatus } from "../../../domain/design";
import { designStatusClass } from "../../../domain/status";
import { COLOR_SWATCHES, formatPrice, photos } from "../../../data/products.mock";
import { Icon } from "../../../components/ui/Icon";
import { Modal } from "../../../components/ui/Modal";
import { DashboardShell } from "../../../components/layout/DashboardShell";
import { MockupCanvas } from "../../../components/commerce/MockupCanvas";
import { getDesignsForOwner } from "../../../services/design.service";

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

const BLANK_PRODUCTS = [
  "Áo thun Cotton Dày Heavyweight (250gsm)",
  "Áo thun Cổ tròn Classic (220gsm)",
  "Áo thun Form rộng Boxy Fit",
] as const;

export function Designer({
  items,
  setItems,
  demoMode = false,
}: {
  items: DesignItem[];
  setItems: Dispatch<SetStateAction<DesignItem[]>>;
  demoMode?: boolean;
}) {
  const [active, setActive] = useState("Tổng quan");
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [filePreset, setFilePreset] = useState<FileSimPreset>("valid");
  const [fileUploaded, setFileUploaded] = useState(true);

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"Tất cả" | DesignStatus>("Tất cả");
  const [versionModalDesign, setVersionModalDesign] = useState<DesignItem | null>(null);

  // Mockup 2D editor state (Step 2)
  const [blankProduct, setBlankProduct] = useState<string>(BLANK_PRODUCTS[0]);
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

  // Metadata state (Step 3)
  const [designName, setDesignName] = useState("");
  const [designCategory, setDesignCategory] = useState("Nghệ thuật Việt");
  const [designTags, setDesignTags] = useState("nghệ thuật việt, đường phố, áo thun");
  const [designDescription, setDesignDescription] = useState("");
  const [basePrice, setBasePrice] = useState(329000);
  const [designLicense, setDesignLicense] = useState("Tôi là tác giả và sở hữu toàn bộ bản quyền");
  const [licenseUploaded, setLicenseUploaded] = useState(false);
  const [editingDesignId, setEditingDesignId] = useState<number | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [wizardNotice, setWizardNotice] = useState("");

  const myItems = getDesignsForOwner(items, "Linh Nguyễn");
  const filteredItems = myItems.filter(
    (item) =>
      (item.name.toLowerCase().includes(query.toLowerCase()) ||
        (item.tags || []).some((t) => t.toLowerCase().includes(query.toLowerCase()))) &&
      (statusFilter === "Tất cả" || item.status === statusFilter),
  );

  const currentCheck = FILE_PRESETS[filePreset];
  const isFileValid =
    fileUploaded &&
    currentCheck.formatOk &&
    currentCheck.sizeOk &&
    currentCheck.dimOk &&
    currentCheck.dpiOk &&
    currentCheck.dupOk;

  const startNewUpload = (step: 1 | 2 | 3 = 1) => {
    setEditingDesignId(null);
    setDesignName("");
    setDesignDescription("");
    setDesignCategory("Nghệ thuật Việt");
    setDesignTags("nghệ thuật việt, đường phố");
    setBasePrice(329000);
    setFilePreset("valid");
    setFileUploaded(true);
    setWizardStep(step);
    setWizardNotice("");
    setActive(step === 2 ? "Mockup 2D" : "Tải mẫu mới");
  };

  const startResubmitFromRejected = (item: DesignItem) => {
    setEditingDesignId(item.id);
    setDesignName(item.name);
    setDesignCategory(item.category);
    setDesignTags((item.tags || []).join(", "));
    setDesignDescription(item.description || "");
    setBasePrice(item.basePrice || 329000);
    setDesignLicense(item.license || "Tôi là tác giả và sở hữu toàn bộ bản quyền");
    setFilePreset("valid");
    setFileUploaded(true);
    setWizardStep(1);
    setWizardNotice(`Đang tạo phiên bản v${(item.versionNo || 1) + 1} cho "${item.name}"`);
    setActive("Tải mẫu mới");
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

  const saveOrSubmitDesign = (targetStatus: "Bản nháp" | "Chờ duyệt") => {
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
              blankProduct,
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
        name: designName.trim() || "Artwork mới của Linh",
        category: designCategory,
        tags: parsedTags,
        description: designDescription.trim() || "Thiết kế áo thun nguyên bản bởi Linh Nguyễn.",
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
        image: photos[2],
        designer: "Linh Nguyễn",
        designerEmail: "linh.nguyen@studio.vn",
        tier: "Designer cấp Bạc",
        license: designLicense,
        proof: licenseUploaded ? "license-commercial.pdf · 1,8 MB" : "Tự khai báo bản quyền gốc",
        resolution: "4800 × 5600 px",
        dpi: 300,
        placement: {
          blankProduct,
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
      <DashboardShell role="designer" active={active} setActive={setActive}>
        {pageHead(
          "Kho sáng tạo",
          "Thư viện mẫu thiết kế",
          "Lọc theo 6 trạng thái chuẩn, xem lịch sử phiên bản và xử lý phản hồi kiểm duyệt.",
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
              <article className="tc-design-library-card" key={item.id}>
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
                  {item.status === "Từ chối" && (
                    <button
                      className="primary dark"
                      onClick={() => startResubmitFromRejected(item)}
                    >
                      Chỉnh sửa & Gửi phiên bản mới
                    </button>
                  )}
                  {item.status === "Bản nháp" && (
                    <button
                      className="primary dark"
                      onClick={() => startResubmitFromRejected(item)}
                    >
                      Tiếp tục hoàn thiện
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
                createdAt: versionModalDesign?.date || "18/03/2025",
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
      <DashboardShell role="designer" active={active} setActive={setActive}>
        <div className="dash-head designer-page-head">
          <div>
            <p>{wizardNotice || "Quy trình tạo mẫu 3 bước"}</p>
            <h1>Upload Wizard & Mockup 2D</h1>
            <span>
              Tải tệp thiết kế, kiểm tra chất lượng tự động, ghép lên phôi áo và gửi kiểm duyệt.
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
                setActive("Tải mẫu mới");
                setWizardStep(num);
              }}
            >
              <i>{activeStep > num ? "✓" : num}</i>
              <span>{label}</span>
            </button>
          ))}
        </div>

        {activeStep === 1 && (
          <section className="designer-panel tc-wizard-card">
            {demoMode && (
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

            <div
              className={`upload-zone ${isFileValid ? "uploaded" : fileUploaded ? "tc-upload-error" : ""}`}
              onClick={() => setFileUploaded(true)}
            >
              <Icon name={isFileValid ? "check" : fileUploaded ? "alert" : "upload"} size={34} />
              <h3>{fileUploaded ? currentCheck.fileName : "Kéo thả tệp PNG hoặc SVG vào đây"}</h3>
              <p>
                {fileUploaded
                  ? `${currentCheck.formatLabel} · ${currentCheck.dimLabel} · ${currentCheck.dpiLabel}`
                  : "Hỗ trợ PNG nền trong suốt hoặc SVG · Tối đa 20 MB · ≥ 2400×2400 px · ≥ 300 DPI"}
              </p>
              <button type="button">Chọn tệp từ máy</button>
            </div>

            <h3 style={{ marginTop: "20px", marginBottom: "10px", fontSize: "15px", fontWeight: 700 }}>
              Kết quả kiểm tra kỹ thuật tự động (5 tiêu chí)
            </h3>
            <div className="tc-validator-table">
              {[
                ["1. Định dạng tệp (PNG nền trong / SVG)", currentCheck.formatLabel, currentCheck.formatOk],
                ["2. Dung lượng tệp (≤ 20 MB)", currentCheck.sizeLabel, currentCheck.sizeOk],
                ["3. Kích thước vùng in (≥ 2400 × 2400 px)", currentCheck.dimLabel, currentCheck.dimOk],
                ["4. Độ phân giải in ấn (≥ 300 DPI)", currentCheck.dpiLabel, currentCheck.dpiOk],
                ["5. Kiểm tra trùng lặp tác phẩm", currentCheck.dupLabel, currentCheck.dupOk],
              ].map(([criterion, detailText, ok]) => (
                <div className="tc-validator-row" key={criterion as string}>
                  <b>{criterion}</b>
                  <span>{detailText}</span>
                  <i className={`tc-status-badge ${ok ? "status-ok" : "status-fail"}`}>
                    {ok ? "Đạt chuẩn" : "Không đạt"}
                  </i>
                </div>
              ))}
            </div>

            {currentCheck.summaryError && (
              <div className="tc-alert-banner danger" style={{ marginTop: "14px" }}>
                <Icon name="alert" size={18} />
                <div>
                  <b>Không thể chuyển sang Bước 2</b>
                  <p>{currentCheck.summaryError}</p>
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
              {/* Left 72px Printify Vertical Tool Rail */}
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

              {/* Center #F7F7F2 Printify Garment Canvas */}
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
                      className="active"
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
                    artworkSrc={photos[2]}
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

              {/* Right Printify Inspector (Compact Circular Swatches + Transform Sliders) */}
              <aside className="tc-pr-inspector">
                <div className="mockup-title">
                  <div>
                    <p>Cấu hình phôi &amp; vị trí in</p>
                    <span>Vùng in 35×45 cm · {mockupSide}</span>
                  </div>
                  <Icon name="edit" size={16} />
                </div>

                <label className="tc-editor-label">
                  Dòng phôi áo
                  <select value={blankProduct} onChange={(e) => setBlankProduct(e.target.value)}>
                    {BLANK_PRODUCTS.map((bp) => (
                      <option key={bp} value={bp}>
                        {bp}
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

            {/* Sticky Printify Bottom Action Bar */}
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
                  onClick={() => {
                    setActive("Tải mẫu mới");
                    setWizardStep(3);
                  }}
                >
                  Lưu sản phẩm &amp; Tiếp tục →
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
                <p>Hoàn tất thông tin hiển thị tại Storefront và gửi đội ngũ kiểm duyệt.</p>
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
                  <option>Nghệ thuật Việt</option>
                  <option>Bộ sưu tập Đô thị</option>
                  <option>Đồ họa tối giản</option>
                  <option>Văn hóa Gen Z</option>
                  <option>Cảm hứng Hoài cổ</option>
                  <option>Thiên nhiên</option>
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
                  {licenseUploaded ? "Đã tải lên · 1,8 MB" : "PDF, JPG hoặc PNG · Tối đa 10 MB"}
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
          <h2>{designName.trim() || "Artwork mới của Linh"}</h2>
          <ul>
            <li>
              <Icon name="check" size={15} /> Đạt 5/5 tiêu chí kỹ thuật tệp in (≥ 300 DPI)
            </li>
            <li>
              <Icon name="check" size={15} /> Mockup {blankProduct} · {sellingColors.length} màu bán ra
            </li>
            <li>
              <Icon name="check" size={15} /> Giá bán đề xuất: {formatPrice(basePrice)}
            </li>
          </ul>
          <div className="review-dialog-actions">
            <button className="outline" onClick={() => setConfirmSubmitOpen(false)}>
              Kiểm tra lại
            </button>
            <button className="add-main" onClick={() => saveOrSubmitDesign("Chờ duyệt")}>
              Xác nhận gửi duyệt
            </button>
          </div>
        </Modal>
      </DashboardShell>
    );
  }

  if (active === "Trạng thái duyệt") {
    const attentionList = myItems.filter((item) => item.status !== "Bản nháp");
    return (
      <DashboardShell role="designer" active={active} setActive={setActive}>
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
              key={item.id}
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

  return (
    <DashboardShell role="designer" active={active} setActive={setActive}>
      <div className="dash-head">
        <div>
          <p>Chào buổi sáng, Linh</p>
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
              <div key={x.id}>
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
              <p>30 ngày qua</p>
              <h2>Hiệu suất mẫu Đang bán</h2>
            </div>
          </div>
          <div className="chart">
            <div className="chart-bars">
              {[35, 58, 42, 72, 54, 82, 66, 90, 76, 96].map((h, i) => (
                <i key={i} style={{ height: `${h}%` }} />
              ))}
            </div>
            <div className="chart-total">
              <span>Doanh thu mẫu thiết kế</span>
              <b>38.420.000 ₫</b>
              <small>+24,8% so với tháng trước</small>
            </div>
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}
