import { QuickActions } from "./components/QuickActions";
import { SyllabiTabs } from "./components/SyllabiTabs";
import { DashboardAnimatedLayout } from "./components/DashboardAnimatedLayout";
import type { Syllabus, SyllabiCard, TabCounts } from "./types";
import { Metadata } from "next";
import { AppPageShell } from "@/components/app-page-shell";

import { getInstructorDashboard } from "@/data/dashboard/get-instructor-dashboard";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "Overview of syllabus",
};

export function colorFromStatus(
  status: Syllabus["status"],
): SyllabiCard["color"] {
  const map: Record<Syllabus["status"], SyllabiCard["color"]> = {
    DRAFT: "chart-1",
    PENDING: "chart-3",
    REVISION: "destructive",
    APPROVED: "chart-2",
  };
  return map[status];
}

export default async function Page() {
  let cards: SyllabiCard[] = [];

  cards = await getInstructorDashboard();

  const counts: TabCounts = {
    drafts: cards.filter((c) => c.status === "Draft").length,
    pending: cards.filter((c) => c.status === "Pending Review").length,
  };

  return (
    <AppPageShell>
      <DashboardAnimatedLayout
        quickActions={<QuickActions cards={cards} />}
        syllabiTabs={<SyllabiTabs cards={cards} counts={counts} />}
      />
    </AppPageShell>
  );
}
