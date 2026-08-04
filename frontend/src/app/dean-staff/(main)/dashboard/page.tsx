import type { Metadata } from "next";

import DeanStaffDashboard from "@/modules/dashboard/components/dean-staff-dashboard";
import { getDeanStaffDashboard } from "@/modules/dashboard/data/get-dean-staff-dashboard";

export const metadata: Metadata = {
  title: "Dashboard | Dean's Staff",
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
