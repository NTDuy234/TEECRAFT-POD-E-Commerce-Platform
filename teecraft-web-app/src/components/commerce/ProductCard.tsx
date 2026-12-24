import { COLOR_SWATCHES, formatPrice } from "../../data/products.mock";
import type { Product } from "../../data/products.mock";
import { Icon } from "../ui/Icon";
import { MockupCanvas } from "./MockupCanvas";

export function ProductCard({
  product,
  onSelect,
  onAdd,
  onSelectArtist,
  liked = false,
  onToggleWishlist,
}: {
  product: Product;
  onSelect: () => void;
  onAdd: (originEl?: HTMLElement | null) => void;
  onSelectArtist?: (artistName: string) => void;
  liked?: boolean;
  onToggleWishlist?: () => void;
}) {
  const isRawDesignerUpload = Boolean(product.image && product.image.includes("/api/media/"));
  return (
    <article className="product-card">
      <div className="product-image" onClick={onSelect}>
        {isRawDesignerUpload ? (
          <div className="tc-card-mockup-wrap">
            <MockupCanvas
              shirtColor={product.swatches?.[0] || COLOR_SWATCHES[0].hex}
              artworkSrc={product.image}
              artworkAlt={`Áo thun ${product.name}`}
              printSide="Mặt trước"
              garment="crew-tee"
              showSafeZone={false}
            />
          </div>
        ) : (
          <img src={product.image} alt={`Áo thun ${product.name}`} />
        )}
        {product.tag && <span className="product-tag">{product.tag}</span>}
        <button
          type="button"
          className={`heart${liked ? " liked" : ""}`}
          aria-label={liked ? "Bỏ yêu thích" : "Yêu thích"}
          aria-pressed={liked}
          style={liked ? { color: "#e11d48", background: "#fff1f2" } : undefined}
          onClick={(e) => {
            e.stopPropagation();
            onToggleWishlist?.();
          }}
        >
          <Icon name="heart" size={17} />
        </button>
        <button
          type="button"
          className="quick-add"
          onClick={(e) => {
            e.stopPropagation();
            onAdd(e.currentTarget.closest(".product-card")?.querySelector("img") || e.currentTarget);
          }}
        >
          Thêm nhanh <Icon name="plus" size={16} />
        </button>
      </div>
      <div className="product-info" onClick={onSelect} style={{ cursor: "pointer" }}>
        <div className="product-swatches" aria-label="Màu phôi áo">
          {(product.swatches && product.swatches.length > 0
            ? product.swatches
            : [COLOR_SWATCHES[0].hex]
          ).map((hex) => {
            const label = COLOR_SWATCHES.find((sw) => sw.hex.toLowerCase() === hex.toLowerCase())?.name || hex;
            return (
              <span
                key={hex}
                className="swatch-dot"
                style={{ backgroundColor: hex }}
                title={label}
              />
            );
          })}
        </div>
        <h3>{product.name}</h3>
        {onSelectArtist ? (
          <button
            type="button"
            className="product-designer-by tf-artist-card-link"
            onClick={(e) => {
              e.stopPropagation();
              onSelectArtist(product.designer);
            }}
          >
            Tác giả: {product.designer}
          </button>
        ) : (
          <span className="product-designer-by">Tác giả: {product.designer}</span>
        )}
        <div className="product-price-row">
          <strong>{formatPrice(product.price)}</strong>
          {((product.soldCount ?? product.sold ?? 0) > 0 || (product.reviewCount ?? 0) > 0) && (
            <span>
              ★ {product.rating}
              {(product.soldCount ?? product.sold ?? 0) > 0
                ? ` · ${product.soldCount ?? product.sold} đã bán`
                : typeof product.reviewCount === "number" && product.reviewCount > 0
                  ? ` (${product.reviewCount})`
                  : ""}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
