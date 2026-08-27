import type { Metadata } from "next";

import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { getAdminOverview } from "@/modules/admin/data/get-admin-overview";
import { AdminDashboard } from "@/modules/admin/components/admin-dashboard";

export const metadata: Metadata = {
  title: "Admin Dashboard",
  description: "System-wide oversight of users, syllabi, book sync, and AI config",
};

export default async function AdminDashboardPage() {
  const result = await getAdminOverview();

  if (!result.ok) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <p className="text-sm text-muted-foreground">{result.error}</p>
      </div>
    );
  }

  return (
    <AppPageShell>
      <AdminDashboard data={result.data} />
    </AppPageShell>
  );
}
