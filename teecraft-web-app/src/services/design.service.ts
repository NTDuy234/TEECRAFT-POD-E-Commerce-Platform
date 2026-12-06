import type { DesignItem } from "../domain/design";

export function getDesignsForOwner(items: DesignItem[], owner: string) {
  return items.filter((item) => !item.designer || item.designer === owner);
}
