import { COLOR_SWATCHES, formatPrice } from "../../data/products.mock";
import type { Product } from "../../data/products.mock";
import { Icon } from "../ui/Icon";

export function ProductCard({
  product,
  onSelect,
  onAdd,
  liked = false,
  onToggleWishlist,
}: {
  product: Product;
  onSelect: () => void;
  onAdd: () => void;
  liked?: boolean;
  onToggleWishlist?: () => void;
}) {
  return (
    <article className="product-card">
      <div className="product-image" onClick={onSelect}>
        <img src={product.image} alt={`Áo thun ${product.name}`} />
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
            onAdd();
          }}
        >
          Thêm nhanh <Icon name="plus" size={16} />
        </button>
      </div>
      <button type="button" className="product-info" onClick={onSelect}>
        <div className="product-swatches" aria-label="Màu phôi áo">
          {COLOR_SWATCHES.slice(0, 5).map((sw) => (
            <span
              key={sw.name}
              className="swatch-dot"
              style={{ backgroundColor: sw.hex }}
              title={sw.name}
            />
          ))}
        </div>
        <h3>{product.name}</h3>
        <span className="product-designer-by">bởi {product.designer}</span>
        <div className="product-price-row">
          <strong>{formatPrice(product.price)}</strong>
          <span>
            ★ {product.rating}
            {typeof product.reviewCount === "number" && product.reviewCount > 0
              ? ` (${product.reviewCount})`
              : ""}{" "}
            · Đã bán {product.soldCount ?? product.sold}
          </span>
        </div>
      </button>
    </article>
  );
}
