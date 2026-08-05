import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { InstructorDashboardAnimatedLayout } from "@/modules/dashboard/components/instructor-dashboard-animated-layout";
import { QuickActions } from "@/modules/dashboard/components/quick-actions";
import { SyllabiTabs } from "@/modules/dashboard/components/syllabi-tabs";
import type { SyllabiCard, TabCounts } from "@/shared/types/dashboard";

const placeholderCards: SyllabiCard[] = Array.from({ length: 6 }, (_, i) => ({
  id: `loading-${i}`,
  courseCode: "IT 101",
  title: "Introduction to Computing",
  updatedAt: "Aug 04, 2026",
  completion: 50,
  status: i % 2 === 0 ? "Draft" : "Pending Review",
  color: i % 2 === 0 ? "primary" : "chart-1",
}));

const counts: TabCounts = { drafts: 3, pending: 3 };

export default function DashboardLoading() {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <InstructorDashboardAnimatedLayout
          quickActions={<QuickActions cards={placeholderCards} />}
          syllabiTabs={<SyllabiTabs cards={placeholderCards} counts={counts} />}
        />
      </PhantomSkeleton>
    </AppPageShell>
  );
}
