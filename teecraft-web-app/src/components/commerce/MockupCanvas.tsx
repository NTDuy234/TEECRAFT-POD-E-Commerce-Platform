export function MockupCanvas({
  shirtColor,
  artworkSrc,
  artworkAlt,
  printSide,
  offsetX = 0,
  offsetY = -6,
  scale = 100,
  rotationDeg = 0,
  showSafeZone = true,
}: {
  shirtColor: string;
  artworkSrc: string;
  artworkAlt: string;
  printSide: "Mặt trước" | "Mặt sau";
  offsetX?: number;
  offsetY?: number;
  scale?: number;
  rotationDeg?: number;
  showSafeZone?: boolean;
}) {
  const isLightShirt = shirtColor.toLowerCase() === "#f8fafc" || shirtColor.toLowerCase() === "#ffffff";
  return (
    <div className="tc-shirt-mockup">
      <svg viewBox="0 0 360 400" className="tc-shirt-svg" aria-hidden="true">
        <path
          d="M112 24 C128 54, 232 54, 248 24 L318 54 L350 132 L292 156 L278 118 L278 378 L82 378 L82 118 L68 156 L10 132 L42 54 Z"
          fill={shirtColor}
          stroke={isLightShirt ? "#cbd5e1" : "#111827"}
          strokeWidth="3"
          strokeLinejoin="round"
        />
        {printSide === "Mặt trước" && (
          <path
            d="M120 26 C140 64, 220 64, 240 26"
            fill="none"
            stroke={isLightShirt ? "#94a3b8" : "rgba(255,255,255,0.22)"}
            strokeWidth="3"
          />
        )}
      </svg>
      <div
        className="tc-safe-print-box"
        style={
          showSafeZone
            ? { borderColor: "#4b5563", borderStyle: "dashed", borderWidth: 1, background: "transparent" }
            : { borderColor: "transparent", background: "transparent" }
        }
      >
        <img
          src={artworkSrc}
          alt={artworkAlt}
          style={{
            transform: `translate(${offsetX}px, ${offsetY}px) scale(${scale / 100}) rotate(${rotationDeg}deg)`,
          }}
        />
      </div>
    </div>
  );
}
