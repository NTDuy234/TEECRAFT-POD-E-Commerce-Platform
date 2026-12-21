import type { GarmentSilhouette } from "./shirtTypes";

export function MockupCanvas({
  shirtColor,
  artworkSrc,
  artworkAlt,
  printSide,
  garment = "crew-tee",
  offsetX = 0,
  offsetY = -6,
  scale = 100,
  rotationDeg = 0,
  showSafeZone = true,
}: {
  shirtColor: string;
  artworkSrc?: string | null;
  artworkAlt: string;
  printSide: "Mặt trước" | "Mặt sau";
  garment?: GarmentSilhouette;
  offsetX?: number;
  offsetY?: number;
  scale?: number;
  rotationDeg?: number;
  showSafeZone?: boolean;
}) {
  const isLightShirt = shirtColor.toLowerCase() === "#f8fafc" || shirtColor.toLowerCase() === "#ffffff";
  const bodyPath =
    garment === "long-sleeve"
      ? "M112 24 C128 54, 232 54, 248 24 L318 54 L348 265 L302 274 L278 118 L278 378 L82 378 L82 118 L58 274 L12 265 L42 54 Z"
      : garment === "heavy-boxy"
        ? "M114 22 C130 50, 230 50, 246 22 L334 54 L358 148 L294 176 L290 124 L290 364 L70 364 L70 124 L66 176 L2 148 L26 54 Z"
        : garment === "oversize-tee"
          ? "M110 24 C128 56, 232 56, 250 24 L328 58 L356 152 L292 172 L282 126 L282 380 L78 380 L78 126 L68 172 L4 152 L32 58 Z"
          : "M112 24 C128 54, 232 54, 248 24 L318 54 L350 132 L292 156 L278 118 L278 378 L82 378 L82 118 L68 156 L10 132 L42 54 Z";
  return (
    <div className="tc-shirt-mockup">
      <svg viewBox="0 0 360 400" className="tc-shirt-svg" aria-hidden="true">
        <path
          d={bodyPath}
          fill={shirtColor}
          stroke={isLightShirt ? "#cbd5e1" : "#111827"}
          strokeWidth="3"
          strokeLinejoin="round"
        />
        {printSide === "Mặt trước" ? (
          <path
            d="M120 26 C140 64, 220 64, 240 26"
            fill="none"
            stroke={isLightShirt ? "#94a3b8" : "rgba(255,255,255,0.22)"}
            strokeWidth="3"
          />
        ) : (
          <path
            d="M120 26 C145 40, 215 40, 240 26"
            fill="none"
            stroke={isLightShirt ? "#94a3b8" : "rgba(255,255,255,0.18)"}
            strokeWidth="2.5"
          />
        )}
      </svg>
      <div
        className="tc-safe-print-box"
        style={
          showSafeZone
            ? {
                position: "absolute",
                top: 94,
                left: "50%",
                transform: "translateX(-50%)",
                marginTop: 0,
                borderColor: "#4b5563",
                borderStyle: "dashed",
                borderWidth: 1,
                background: "transparent",
              }
            : {
                position: "absolute",
                top: 94,
                left: "50%",
                transform: "translateX(-50%)",
                marginTop: 0,
                borderColor: "transparent",
                background: "transparent",
              }
        }
      >
        {artworkSrc ? (
          <img
            src={artworkSrc}
            alt={artworkAlt}
            style={{
              transform: `translate(${offsetX}px, ${offsetY}px) scale(${scale / 100}) rotate(${rotationDeg}deg)`,
            }}
          />
        ) : (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 4,
              textAlign: "center",
              padding: 12,
              color: isLightShirt ? "#64748b" : "rgba(255,255,255,0.65)",
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            <span>{printSide} để trơn</span>
            <small style={{ fontWeight: 400, opacity: 0.8 }}>Chưa gắn hình in</small>
          </div>
        )}
      </div>
    </div>
  );
}
