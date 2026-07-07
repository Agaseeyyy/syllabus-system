import type { Metadata } from "next";

import ProgramChairDashboard from "@/modules/dashboard/components/program-chair-dashboard";

export const metadata: Metadata = {
  title: "Dashboard | Program Chair",
  description:
    "Overview of program compliance, faculty submissions, and recent syllabus revisions.",
};

export default function ProgramChairDashboardPage() {
  return <ProgramChairDashboard />;
}
