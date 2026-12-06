import type { ReactNode } from "react";

export function StatusBadge({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <i className={`tc-status-badge ${className}`.trim()}>{children}</i>;
}
