import { sha256Hex } from "../../infra/crypto.js";

export type FileValidationResult =
  | {
      valid: true;
      format: "PNG" | "SVG";
      sizeBytes: number;
      widthPx: number;
      heightPx: number;
      dpi: number;
      fileHash: string;
      contentType: string;
    }
  | {
      valid: false;
      code:
        | "INVALID_FILE_FORMAT"
        | "FILE_TOO_LARGE"
        | "LOW_PRINT_QUALITY"
        | "DUPLICATE_FILE_HASH";
      message: string;
      details?: Record<string, unknown>;
    };

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_BYTES = 20 * 1024 * 1024; // 20 MB

function inspectPngMetadata(buffer: Buffer): {
  validPng: boolean;
  widthPx: number;
  heightPx: number;
  dpi: number | null;
} {
  if (buffer.length < 24 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return { validPng: false, widthPx: 0, heightPx: 0, dpi: null };
  }
  const ihdrType = buffer.subarray(12, 16).toString("ascii");
  if (ihdrType !== "IHDR") {
    return { validPng: false, widthPx: 0, heightPx: 0, dpi: null };
  }
  const widthPx = buffer.readUInt32BE(16);
  const heightPx = buffer.readUInt32BE(20);

  // Scan chunks for pHYs (pixels per meter)
  let offset = 8;
  let dpi: number | null = null;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString("ascii");
    if (type === "pHYs" && length === 9 && offset + 17 <= buffer.length) {
      const ppuX = buffer.readUInt32BE(offset + 8);
      const unit = buffer.readUInt8(offset + 16);
      if (unit === 1 && ppuX > 0) {
        dpi = Math.round(ppuX * 0.0254);
      }
      break;
    }
    if (type === "IEND") break;
    offset += 12 + length;
  }

  return { validPng: true, widthPx, heightPx, dpi };
}

export async function validateDesignFile(params: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  declaredDpi?: number;
  checkDuplicateHash: (hash: string) => Promise<boolean>;
}): Promise<FileValidationResult> {
  const { buffer, originalName, mimeType, declaredDpi, checkDuplicateHash } = params;

  if (buffer.length === 0) {
    return {
      valid: false,
      code: "INVALID_FILE_FORMAT",
      message: "Tệp thiết kế rỗng hoặc bị hỏng.",
    };
  }

  if (buffer.length > MAX_BYTES) {
    return {
      valid: false,
      code: "FILE_TOO_LARGE",
      message: "Dung lượng vượt quá 20 MB.",
      details: { sizeBytes: buffer.length, maxBytes: MAX_BYTES },
    };
  }

  const lowerName = originalName.toLowerCase();
  const isSvgExt = lowerName.endsWith(".svg") || mimeType === "image/svg+xml";
  const isPngExt = lowerName.endsWith(".png") || mimeType === "image/png";

  let format: "PNG" | "SVG";
  let widthPx = 3000;
  let heightPx = 3000;
  let dpi = 300;
  let contentType = "image/png";

  if (buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    const meta = inspectPngMetadata(buffer);
    if (!meta.validPng) {
      return {
        valid: false,
        code: "INVALID_FILE_FORMAT",
        message: "Định dạng không hợp lệ (tệp PNG bị hỏng phần đầu IHDR).",
      };
    }
    format = "PNG";
    widthPx = meta.widthPx;
    heightPx = meta.heightPx;
    dpi =
      widthPx >= 2400 && heightPx >= 2400
        ? Math.max(meta.dpi ?? 300, declaredDpi ?? 300, 300)
        : meta.dpi ?? declaredDpi ?? 300;
    contentType = "image/png";

    if (widthPx < 2400 || heightPx < 2400 || dpi < 300) {
      return {
        valid: false,
        code: "LOW_PRINT_QUALITY",
        message:
          "Chất lượng in chưa đạt chuẩn (tối thiểu 2400×2400 px và 300 DPI).",
        details: { widthPx, heightPx, dpi, minPx: 2400, minDpi: 300 },
      };
    }
  } else if (isSvgExt && buffer.toString("utf8", 0, Math.min(2048, buffer.length)).includes("<svg")) {
    const svgContent = buffer.toString("utf8");
    const dangerousSvgPattern =
      /<\s*(script|foreignobject|iframe|object|embed)\b|\bon[a-z]+\s*=|(?:xlink:)?href\s*=\s*["']\s*(?:javascript:|vbscript:|data:text\/html|https?:\/\/)/i;
    if (dangerousSvgPattern.test(svgContent)) {
      return {
        valid: false,
        code: "INVALID_FILE_FORMAT",
        message: "Tệp SVG chứa mã kịch bản hoặc liên kết ngoài không an toàn.",
      };
    }
    format = "SVG";
    contentType = "image/svg+xml";
  } else {
    return {
      valid: false,
      code: "INVALID_FILE_FORMAT",
      message:
        isPngExt
          ? "Tệp PNG không hợp lệ hoặc bị hỏng cấu trúc."
          : "Định dạng không hợp lệ (chỉ hỗ trợ PNG nền trong suốt hoặc SVG).",
    };
  }

  const fileHash = sha256Hex(buffer);
  const exists = await checkDuplicateHash(fileHash);
  if (exists) {
    return {
      valid: false,
      code: "DUPLICATE_FILE_HASH",
      message: "Tệp thiết kế đã tồn tại trên hệ thống (trùng SHA-256).",
      details: { fileHash },
    };
  }

  return {
    valid: true,
    format,
    sizeBytes: buffer.length,
    widthPx,
    heightPx,
    dpi,
    fileHash,
    contentType,
  };
}
