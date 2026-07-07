import { AppPageShell } from "@/shared/components/app-page-shell";

import { getInstructorDashboard } from "@/modules/dashboard/data/get-instructor-dashboard";
import { InstructorDashboardAnimatedLayout } from "@/modules/dashboard/components/InstructorDashboardAnimatedLayout";
import { QuickActions } from "@/modules/dashboard/components/QuickActions";
import { SyllabiTabs } from "@/modules/dashboard/components/SyllabiTabs";
import type { TabCounts } from "@/modules/dashboard/types";

export default async function InstructorDashboard() {
  const cards = await getInstructorDashboard();

  const counts: TabCounts = {
    drafts: cards.filter((c) => c.status === "Draft").length,
    pending: cards.filter((c) => c.status === "Pending Review").length,
  };

  return (
    <AppPageShell>
      <InstructorDashboardAnimatedLayout
        quickActions={<QuickActions cards={cards} />}
        syllabiTabs={<SyllabiTabs cards={cards} counts={counts} />}
      />
    </AppPageShell>
  );
}
