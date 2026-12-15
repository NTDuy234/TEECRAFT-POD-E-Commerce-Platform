import type { DesignItem } from "../domain/design";
import { products, type Product } from "../data/products.mock";

const DESIGN_PRODUCT_ALIASES: Record<string, string> = {
  "sai gon after dark": "sai gon sau nua dem",
  "sài gòn after dark": "sài gòn sau nửa đêm",
};

function normalizeTitle(value: string): string {
  const clean = value.trim().toLowerCase();
  return DESIGN_PRODUCT_ALIASES[clean] || clean;
}

function findMatchingDesign(productName: string, designItems: DesignItem[]): DesignItem | undefined {
  const key = normalizeTitle(productName);
  return designItems.find((d) => normalizeTitle(d.name) === key);
}

/**
 * Derive active Storefront catalog from base products plus newly approved designs,
 * automatically hiding any product whose design received a SHTT Takedown.
 */
export function deriveStoreCatalog(designItems: DesignItem[]): Product[] {
  const baseKeys = new Set(products.map((p) => normalizeTitle(p.name)));

  const newlyPublished: Product[] = designItems
    .filter((d) => d.status === "Đang bán" && !baseKeys.has(normalizeTitle(d.name)))
    .map((d) => ({
      id: 1000 + d.id,
      name: d.name,
      category: d.category,
      price: d.basePrice || 329000,
      designer: d.designer || "Linh Nguyễn",
      image: d.image,
      rating: "5.0",
      sold: d.sales || 0,
      swatches: d.placement?.availableColors?.slice(0, 4) || ["#22252A", "#1F2A44", "#F8FAFC"],
      tag: "Mới",
    }));

  const visibleBase = products.filter((p) => {
    const matched = findMatchingDesign(p.name, designItems);
    return matched?.status !== "Đã gỡ (SHTT)";
  });

  return [...newlyPublished, ...visibleBase];
}

/** Check whether a product currently in Cart/Checkout has been TakenDown in P1/P3. */
export function isProductTakenDownByDesign(
  productId: number,
  designItems: DesignItem[],
): boolean {
  const allKnown = [
    ...products,
    ...designItems.map((d) => ({ id: 1000 + d.id, name: d.name })),
  ];
  const target = allKnown.find((p) => p.id === productId);
  if (!target) return false;
  const matched = findMatchingDesign(target.name, designItems);
  return matched?.status === "Đã gỡ (SHTT)";
}
