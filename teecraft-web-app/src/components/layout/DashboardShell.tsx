import type React from "react";
import { Sidebar } from "./Sidebar";

export function DashboardShell({
  role,
  active,
  setActive,
  pendingApprovalCount,
  failedProductionCount,
  displayName,
  profileLabel,
  onOpenArtistShop,
  children,
}: {
  role: "designer" | "admin" | "factory";
  active: string;
  setActive: (x: string) => void;
  pendingApprovalCount?: number;
  failedProductionCount?: number;
  displayName?: string;
  profileLabel?: string;
  onOpenArtistShop?: () => void;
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
        profileLabel={profileLabel}
        onOpenArtistShop={onOpenArtistShop}
      />
      <main className="dashboard-main">{children}</main>
    </div>
  );
}
