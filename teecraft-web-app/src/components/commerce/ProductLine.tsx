import type { StoreOrderLine } from "../../domain/order";
import { formatPrice } from "../../data/products.mock";

export function ProductLine({ line }: { line: StoreOrderLine }) {
  return (
    <div>
      <img src={line.image} alt={line.name} />
      <span>
        <b>{line.name}</b>
        <small>
          {line.color} / {line.size} - Số lượng {line.quantity}
        </small>
      </span>
      <strong>{formatPrice(line.unitPrice * line.quantity)}</strong>
    </div>
  );
}
