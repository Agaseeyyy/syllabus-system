import type { Metadata } from "next";

import DeanStaffDashboard from "@/modules/dashboard/components/dean-staff-dashboard";

export const metadata: Metadata = {
  title: "Dashboard | Dean's Staff",
  description: "Dean staff finalization dashboard and document control overview.",
};

export default function DeanStaffDashboardPage() {
  return <DeanStaffDashboard />;
}
