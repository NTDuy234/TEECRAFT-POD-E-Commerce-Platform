import * as THREE from "three";
import type { FabricLineMeta, GarmentSilhouette } from "./shirtTypes";

export type GarmentArtworkMeta = {
  id: number;
  name: string;
  category: string;
  designer: string;
  imageSrc?: string;
};

function isLightHex(hex: string): boolean {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b > 175;
}

/** Natural studio textile dye tones avoiding crushed #000 black or clipped #fff white. */
export function resolveCottonBaseHex(shirtColor: string): string {
  const lower = shirtColor.toLowerCase();
  if (lower === "#18181b" || lower === "#22252a") return "#1d1f24";
  if (lower === "#f8fafc" || lower === "#ffffff") return "#edf0f4";
  return shirtColor;
}

/** Generates true Tangent-Space RGB Normal Maps + Roughness Maps via Sobel height differentiation. */
export function createFabricMaps(
  type: "knit" | "fleece" | "twill" | "ribbed",
  repeatX = 18,
  repeatY = 18,
): { normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 256;
  const height = new Float32Array(size * size);
  const roughData = new Uint8ClampedArray(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let h = 0.5;
      let rVal = 232;

      if (type === "knit") {
        // Authentic interlock single-jersey V-loop stitches
        const gx = (x % 8) / 8;
        const gy = (y % 8) / 8;
        const vShape = Math.abs(gx - 0.5) * 2;
        const loop = Math.sin(((gy + vShape * 0.45) % 1) * Math.PI);
        const microNoise = ((Math.sin(x * 1.7 + y * 2.3) + 1) * 0.5) * 0.15;
        h = 0.3 + loop * 0.52 + microNoise;
        rVal = 228 + Math.round((1 - loop) * 22);
      } else if (type === "fleece") {
        // Organic multi-octave cotton fleece nap + soft cloth weave
        const n1 = Math.sin(x * 0.65) * Math.cos(y * 0.65);
        const n2 = Math.sin(x * 1.9 + y * 1.3) * 0.5;
        const n3 = Math.cos(x * 3.1 - y * 2.7) * 0.35;
        h = 0.5 + (n1 + n2 + n3) * 0.19;
        rVal = 236 + Math.round(h * 16);
      } else if (type === "twill") {
        // Sharp 45-degree flight-nylon / cotton twill diagonal ridges
        const diag = ((x + y) % 8) / 8;
        const rib = Math.sin(diag * Math.PI * 2) * 0.36;
        const cross = Math.cos(((x - y + size) % 16) / 16 * Math.PI * 2) * 0.08;
        h = 0.5 + rib + cross;
        rVal = 178 + Math.round((0.5 - rib) * 34);
      } else {
        // Crisp 1x1 elastic collar/cuff rib channels
        const phase = (x % 12) / 12;
        const flute = Math.sin(phase * Math.PI * 2);
        const crossThread = Math.sin((y % 6) / 6 * Math.PI) * 0.14;
        h = 0.5 + flute * 0.4 + crossThread;
        rVal = 225 + Math.round((1 - Math.abs(flute)) * 22);
      }

      height[y * size + x] = h;
      const pIdx = (y * size + x) * 4;
      roughData[pIdx] = rVal;
      roughData[pIdx + 1] = rVal;
      roughData[pIdx + 2] = rVal;
      roughData[pIdx + 3] = 255;
    }
  }

  // Convert height field to tangent-space RGB Normal Canvas
  const normCanvas = document.createElement("canvas");
  normCanvas.width = size;
  normCanvas.height = size;
  const nCtx = normCanvas.getContext("2d")!;
  const normImg = nCtx.createImageData(size, size);
  const strength = type === "ribbed" ? 4.2 : type === "fleece" ? 3.2 : type === "twill" ? 2.6 : 2.8;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const dX = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dY = (height[yp * size + x] - height[ym * size + x]) * strength;
      const len = Math.hypot(dX, dY, 1);

      const nx = (-dX / len) * 0.5 + 0.5;
      const ny = (-dY / len) * 0.5 + 0.5;
      const nz = (1 / len) * 0.5 + 0.5;

      const idx = (y * size + x) * 4;
      normImg.data[idx] = Math.round(nx * 255);
      normImg.data[idx + 1] = Math.round(ny * 255);
      normImg.data[idx + 2] = Math.round(nz * 255);
      normImg.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(normImg, 0, 0);

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext("2d")!;
  rCtx.putImageData(new ImageData(roughData, size, size), 0, 0);

  const normTex = new THREE.CanvasTexture(normCanvas);
  normTex.wrapS = THREE.RepeatWrapping;
  normTex.wrapT = THREE.RepeatWrapping;
  normTex.repeat.set(repeatX, repeatY);
  normTex.needsUpdate = true;

  const roughTex = new THREE.CanvasTexture(roughCanvas);
  roughTex.wrapS = THREE.RepeatWrapping;
  roughTex.wrapT = THREE.RepeatWrapping;
  roughTex.repeat.set(repeatX, repeatY);
  roughTex.needsUpdate = true;

  return { normalMap: normTex, roughnessMap: roughTex };
}

/** Checks corners of an image to detect transparent PNG cutouts vs rectangular photos/posters. */
function isTransparentCutout(img: HTMLImageElement): boolean {
  try {
    const probe = document.createElement("canvas");
    probe.width = 16;
    probe.height = 16;
    const pCtx = probe.getContext("2d");
    if (!pCtx) return false;
    pCtx.drawImage(img, 0, 0, 16, 16);
    const corners = [
      pCtx.getImageData(0, 0, 1, 1).data[3],
      pCtx.getImageData(15, 0, 1, 1).data[3],
      pCtx.getImageData(0, 15, 1, 1).data[3],
      pCtx.getImageData(15, 15, 1, 1).data[3],
    ];
    return corners.some((a) => a < 235);
  } catch {
    return false;
  }
}

/** Paints high-clarity uncropped DTG artwork (supports transparent PNG cutouts & scraped rectangular product images cleanly). */
function paintEditorialGraphic(
  ctx: CanvasRenderingContext2D,
  art: GarmentArtworkMeta,
  artworkImg: HTMLImageElement | null,
  cx: number,
  topY: number,
  boxW: number,
  boxH: number,
  isLightGarment: boolean,
  isLeftChestOnly: boolean,
) {
  ctx.save();

  const inkPrimary = isLightGarment ? "#0f172a" : "#f8fafc";
  const inkMuted = isLightGarment ? "#475569" : "#cbd5e1";
  const accentA =
    art.category.includes("Nghệ thuật")
      ? "#ef4444"
      : art.category.includes("Thiên nhiên")
        ? "#0ea5e9"
        : art.category.includes("Hoài cổ")
          ? "#f59e0b"
          : "#14b8a6";
  const accentB =
    art.category.includes("Nghệ thuật")
      ? "#f59e0b"
      : art.category.includes("Đô thị")
        ? "#818cf8"
        : art.category.includes("Gen Z")
          ? "#ec4899"
          : "#22d3ee";

  const drawRoundedClip = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  };

  if (isLeftChestOnly) {
    const maxDim = boxW * 0.92;
    if (artworkImg && artworkImg.naturalWidth > 0) {
      const transparent = isTransparentCutout(artworkImg);
      const scale = Math.min(maxDim / artworkImg.naturalWidth, (maxDim * 1.1) / artworkImg.naturalHeight);
      const dw = artworkImg.naturalWidth * scale;
      const dh = artworkImg.naturalHeight * scale;
      const dx = cx - dw / 2;
      const dy = topY;

      if (transparent) {
        ctx.drawImage(artworkImg, dx, dy, dw, dh);
      } else {
        ctx.save();
        drawRoundedClip(dx, dy, dw, dh, Math.min(dw, dh) * 0.1);
        ctx.clip();
        ctx.drawImage(artworkImg, dx, dy, dw, dh);
        ctx.restore();
        ctx.strokeStyle = isLightGarment ? "rgba(15,23,42,0.18)" : "rgba(255,255,255,0.22)";
        ctx.lineWidth = Math.max(2, boxW * 0.02);
        drawRoundedClip(dx, dy, dw, dh, Math.min(dw, dh) * 0.1);
        ctx.stroke();
      }
      ctx.fillStyle = inkPrimary;
      ctx.textAlign = "center";
      ctx.font = `800 ${Math.max(11, Math.round(boxW * 0.13))}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText("TEECRAFT - VN", cx, dy + dh + boxW * 0.16);
    } else {
      const r = boxW * 0.42;
      const cy = topY + r;
      const grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      grad.addColorStop(0, accentA);
      grad.addColorStop(1, accentB);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // Hero DTG Graphic Print Area: full uncropped "contain" fit so scraped artworks stay 100% pure & clear
  const panelW = boxW * 0.92;
  const panelH = boxH * 0.74;
  let actualBottomY = topY + panelH;

  if (artworkImg && artworkImg.naturalWidth > 0) {
    const transparent = isTransparentCutout(artworkImg);
    const uvAspectComp = 0.84;
    const scale = Math.min((panelW / uvAspectComp) / artworkImg.naturalWidth, panelH / artworkImg.naturalHeight);
    const dw = artworkImg.naturalWidth * scale * uvAspectComp;
    const dh = artworkImg.naturalHeight * scale;
    const dx = cx - dw / 2;
    const dy = topY + (panelH - dh) * 0.45;
    actualBottomY = dy + dh;

    if (transparent) {
      // Transparent PNG cutout melts seamlessly onto the shirt fibers with zero box border
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.16)";
      ctx.shadowBlur = 10;
      ctx.drawImage(artworkImg, dx, dy, dw, dh);
      ctx.restore();
    } else {
      // Opaque scraped photo/poster rendered 100% pure (zero darkening overlay, zero corner bar)
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.24)";
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 4;
      drawRoundedClip(dx, dy, dw, dh, Math.min(dw, dh) * 0.032);
      ctx.fillStyle = isLightGarment ? "#ffffff" : "#1e293b";
      ctx.fill();
      ctx.restore();

      ctx.save();
      drawRoundedClip(dx, dy, dw, dh, Math.min(dw, dh) * 0.032);
      ctx.clip();
      ctx.drawImage(artworkImg, dx, dy, dw, dh);
      ctx.restore();

      ctx.strokeStyle = isLightGarment ? "rgba(15, 23, 42, 0.14)" : "rgba(255, 255, 255, 0.20)";
      ctx.lineWidth = Math.max(2, boxW * 0.006);
      drawRoundedClip(dx, dy, dw, dh, Math.min(dw, dh) * 0.032);
      ctx.stroke();
    }
  } else {
    const radius = Math.min(panelW, panelH) * 0.42;
    const motifCy = topY + panelH * 0.5;
    const sunGrad = ctx.createLinearGradient(cx - radius, motifCy - radius, cx + radius, motifCy + radius);
    sunGrad.addColorStop(0, accentA);
    sunGrad.addColorStop(1, accentB);
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(cx, motifCy, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/** Paints full garment 2048x2048 UV texture: cotton/twill/wash dye, seam twin-stitches, AO, hem label & DTG print. */
export function paintGarmentTextureCanvas(
  canvas: HTMLCanvasElement,
  shirtColor: string,
  fabric: FabricLineMeta,
  garment: GarmentSilhouette,
  isOpenFront: boolean,
  hasKangarooPocket: boolean,
  printSide: "Mặt trước" | "Mặt sau",
  artwork: GarmentArtworkMeta,
  artworkImg: HTMLImageElement | null,
  dualSide?: {
    frontEnabled: boolean;
    backEnabled: boolean;
    backArtworkImg?: HTMLImageElement | null;
  },
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const W = canvas.width;
  const H = canvas.height;
  const baseHex = resolveCottonBaseHex(shirtColor);
  const light = isLightHex(baseHex);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, W, H);

  if (fabric.washEffect) {
    ctx.save();
    for (let i = 0; i < 48; i++) {
      const gx = ((i * 251) % 97) / 97 * W;
      const gy = ((i * 193) % 89) / 89 * H;
      const gr = W * (0.09 + (i % 5) * 0.035);
      const grad = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
      const washTint = light ? "rgba(100,116,139,0.16)" : "rgba(255,255,255,0.13)";
      grad.addColorStop(0, washTint);
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
    }
    ctx.restore();
  }

  // Subtle side-panel tailoring shading & top shoulder AO
  const sideShadowL = ctx.createLinearGradient(0, 0, W * 0.09, 0);
  sideShadowL.addColorStop(0, light ? "rgba(15,23,42,0.08)" : "rgba(0,0,0,0.22)");
  sideShadowL.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = sideShadowL;
  ctx.fillRect(0, 0, W * 0.09, H);

  const sideShadowR = ctx.createLinearGradient(W * 0.41, 0, W * 0.59, 0);
  sideShadowR.addColorStop(0, "rgba(0,0,0,0)");
  sideShadowR.addColorStop(0.5, light ? "rgba(15,23,42,0.08)" : "rgba(0,0,0,0.22)");
  sideShadowR.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = sideShadowR;
  ctx.fillRect(W * 0.41, 0, W * 0.18, H);

  // Twin-needle coverstitch hems & side seams
  ctx.save();
  ctx.strokeStyle = light ? "rgba(15,23,42,0.16)" : "rgba(255,255,255,0.14)";
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(0, H * 0.945);
  ctx.lineTo(W, H * 0.945);
  ctx.moveTo(0, H * 0.958);
  ctx.lineTo(W, H * 0.958);
  ctx.moveTo(W * 0.5, H * 0.25);
  ctx.lineTo(W * 0.5, H);
  ctx.stroke();

  if (garment === "sweatshirt") {
    ctx.beginPath();
    ctx.moveTo(W * 0.225, H * 0.13);
    ctx.lineTo(W * 0.25, H * 0.23);
    ctx.lineTo(W * 0.275, H * 0.13);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();

  // Prominent high-clarity DTG Artwork aligned orthogonally across chest & back panels (1:1 aspect ratio)
  if (dualSide) {
    if (dualSide.frontEnabled) {
      if (isOpenFront) {
        paintEditorialGraphic(ctx, artwork, artworkImg, W * 0.325, H * 0.24, W * 0.115, H * 0.19, light, true);
      } else {
        const topY = hasKangarooPocket ? H * 0.14 : H * 0.16;
        const printH = hasKangarooPocket ? H * 0.34 : H * 0.44;
        paintEditorialGraphic(ctx, artwork, artworkImg, W * 0.25, topY, W * 0.225, printH, light, false);
      }
    }
    if (dualSide.backEnabled) {
      paintEditorialGraphic(
        ctx,
        artwork,
        dualSide.backArtworkImg ?? artworkImg,
        W * 0.75,
        H * 0.16,
        W * 0.225,
        H * 0.44,
        light,
        false,
      );
    }
  } else if (isOpenFront && printSide === "Mặt trước") {
    paintEditorialGraphic(ctx, artwork, artworkImg, W * 0.325, H * 0.24, W * 0.115, H * 0.19, light, true);
  } else {
    const centerX = printSide === "Mặt trước" ? W * 0.25 : W * 0.75;
    const topY = printSide === "Mặt trước" ? (hasKangarooPocket ? H * 0.14 : H * 0.16) : H * 0.16;
    const printH = hasKangarooPocket && printSide === "Mặt trước" ? H * 0.34 : H * 0.44;
    paintEditorialGraphic(ctx, artwork, artworkImg, centerX, topY, W * 0.225, printH, light, false);
  }

  // Subtle woven hem tag near bottom front left (wearer's left -> u ~ 0.36)
  ctx.save();
  ctx.fillStyle = light ? "#1e293b" : "#f8fafc";
  ctx.fillRect(W * 0.355, H * 0.918, W * 0.026, H * 0.024);
  ctx.fillStyle = "#14b8a6";
  ctx.fillRect(W * 0.357, H * 0.923, W * 0.022, H * 0.005);
  ctx.restore();

  // Micro cotton ink absorption grain
  ctx.save();
  ctx.globalAlpha = 0.03;
  ctx.fillStyle = "#ffffff";
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
  ctx.fillStyle = "#000000";
  for (let x = 0; x < W; x += 6) ctx.fillRect(x, 0, 1, H);
  ctx.restore();

  if (dualSide ? !dualSide.backEnabled : printSide === "Mặt trước") {
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = light ? "#1e293b" : "#e2e8f0";
    ctx.font = `700 16px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(`TEECRAFT - ${fabric.weightLabel.toUpperCase()}`, W * 0.75, H * 0.14);
    ctx.restore();
  }
}

/** Generates dynamic 2D flatlay technical blueprint reflecting active garment cut & color. */
export function buildGarmentFlatlayUrl(
  garment: GarmentSilhouette,
  shirtColor: string,
  title: string,
  side: "Mặt trước" | "Mặt sau",
): string {
  const fill = resolveCottonBaseHex(shirtColor);
  const light = isLightHex(fill);
  const stroke = light ? "#94a3b8" : "#0f172a";
  const accent = light ? "#0d9488" : "#2dd4bf";
  const ink = light ? "#0f172a" : "#f8fafc";

  const isLong = garment !== "crew-tee" && garment !== "oversize-tee" && garment !== "heavy-boxy";
  const hasHood = garment === "hoodie" || garment === "zip-hoodie";
  const isZip = garment === "zip-hoodie" || garment === "bomber";
  const isSnap = garment === "coach";
  const isKangaroo = garment === "hoodie";

  const sleeves = isLong
    ? `<path d="M128 112 L52 170 L68 332 L106 332 L116 205 L128 190 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/>
       <path d="M272 112 L348 170 L332 332 L294 332 L284 205 L272 190 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/>`
    : `<path d="M128 112 L68 158 L92 222 L128 194 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/>
       <path d="M272 112 L332 158 L308 222 L272 194 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/>`;

  const hoodSvg = hasHood
    ? `<path d="M148 106 Q160 56 200 54 Q240 56 252 106 Q200 130 148 106 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/>`
    : "";

  const centerHardware = isZip
    ? `<line x1="200" y1="112" x2="200" y2="380" stroke="${accent}" stroke-width="3" stroke-dasharray="4 2"/>`
    : isSnap
      ? `<circle cx="200" cy="145" r="4" fill="${accent}"/><circle cx="200" cy="195" r="4" fill="${accent}"/><circle cx="200" cy="245" r="4" fill="${accent}"/><circle cx="200" cy="295" r="4" fill="${accent}"/>`
      : "";

  const pocketSvg = isKangaroo
    ? `<path d="M142 292 L258 292 L270 364 L130 364 Z" fill="${fill}" stroke="${stroke}" stroke-width="2" opacity="0.92"/>`
    : "";

  const crest =
    (isZip || isSnap) && side === "Mặt trước"
      ? `<circle cx="234" cy="176" r="18" fill="${accent}" opacity="0.9"/><text x="234" y="181" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">TC</text>`
      : `<rect x="155" y="156" width="90" height="86" rx="10" fill="none" stroke="${accent}" stroke-width="2.5"/><text x="200" y="204" text-anchor="middle" font-size="13" font-weight="800" fill="${ink}">${title.slice(0, 12)}</text>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 415">
    <defs><radialGradient id="bg" cx="50%" cy="45%" r="60%"><stop offset="0%" stop-color="#ffffff"/><stop offset="100%" stop-color="#e2e8f0"/></radialGradient></defs>
    <rect width="400" height="415" fill="url(#bg)"/>
    ${sleeves}
    <path d="M128 112 Q200 132 272 112 L278 380 Q200 388 122 380 Z" fill="${fill}" stroke="${stroke}" stroke-width="2.5"/>
    ${hoodSvg}
    ${pocketSvg}
    ${centerHardware}
    ${crest}
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
