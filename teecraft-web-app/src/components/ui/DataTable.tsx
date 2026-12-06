import type { ReactNode } from "react";

export function DataTable({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`admin-table-wrap ${className}`.trim()}>{children}</div>;
}
