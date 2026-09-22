import type { Metadata } from "next";

import DeanStaffDashboard from "@/modules/dashboard/components/dean-staff-dashboard";
import { getDeanStaffDashboard } from "@/modules/dashboard/data/get-dean-staff-dashboard";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: "Dashboard | Dean Staff",
  description:
    "Dean staff print queue dashboard — track syllabi awaiting format & standards review.",
};

export default async function DeanStaffDashboardPage() {
  const result = await getDeanStaffDashboard();

  if (!result.ok) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-sm text-muted-foreground">{result.error}</p>
      </div>
    );
  }

  return (
    <DeanStaffDashboard
      counts={result.data.counts}
      items={result.data.items}
    />
  );
}
