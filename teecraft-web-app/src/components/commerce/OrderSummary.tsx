import type { ReactNode } from "react";

export function OrderSummary({ children }: { children: ReactNode }) {
  return <aside className="summary">{children}</aside>;
}
