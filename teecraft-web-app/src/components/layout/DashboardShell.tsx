import type React from "react";
import { Sidebar } from "./Sidebar";

export function DashboardShell({
  role,
  active,
  setActive,
  pendingApprovalCount,
  failedProductionCount,
  displayName,
  children,
}: {
  role: "designer" | "admin" | "factory";
  active: string;
  setActive: (x: string) => void;
  pendingApprovalCount?: number;
  failedProductionCount?: number;
  displayName?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="dashboard-shell">
      <Sidebar
        role={role}
        active={active}
        setActive={setActive}
        pendingApprovalCount={pendingApprovalCount}
        failedProductionCount={failedProductionCount}
        displayName={displayName}
      />
      <main className="dashboard-main">{children}</main>
    </div>
  );
}
