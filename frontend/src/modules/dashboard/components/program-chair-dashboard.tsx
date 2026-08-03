import { AppPageShell } from "@/shared/components/layouts/app-page-shell";

import { CourseRepositoryCard } from "@/modules/dashboard/components/course-repository-card";
import { FacultySubmissionCard } from "@/modules/dashboard/components/faculty-submission-card";
import { ProgramChairDashboardAnimatedLayout } from "@/modules/dashboard/components/program-chair-dashboard-animated-layout";
import { ProgramChairDashboardCard } from "@/modules/dashboard/components/program-chair-dashboard-card";
import { ProgramComplianceCard } from "@/modules/dashboard/components/program-compliance-card";
import type { ComplianceStat } from "@/modules/dashboard/components/program-compliance-card";
import { RecentRevisionsTable } from "@/modules/dashboard/components/recent-revisions-table";
import type { SyllabusRevision } from "@/modules/dashboard/components/recent-revisions-table/columns";
import { getReviewQueue } from "@/modules/review/data/get-review-queue";

function buildComplianceStats(stats: {
  pendingCount: number;
  underRevisionCount: number;
  approvedYtdCount: number;
  draftCount: number;
}): ComplianceStat[] {
  const total = Math.max(
    1,
    stats.pendingCount +
      stats.underRevisionCount +
      stats.approvedYtdCount +
      stats.draftCount,
  );
  const pct = (n: number) => Math.round((n / total) * 100);
  return [
    {
      label: "Approved",
      percentage: pct(stats.approvedYtdCount),
      color: "text-chart-2",
      dotColor: "bg-chart-2",
    },
    {
      label: "Pending",
      percentage: pct(stats.pendingCount),
      color: "text-chart-3",
      dotColor: "bg-chart-3",
    },
    {
      label: "Draft",
      percentage: pct(stats.draftCount),
      color: "text-muted-foreground",
      dotColor: "bg-muted-foreground",
    },
    {
      label: "Under Revision",
      percentage: pct(stats.underRevisionCount),
      color: "text-chart-1",
      dotColor: "bg-chart-1",
    },
  ];
}

export default async function ProgramChairDashboard() {
  const queue = await getReviewQueue().catch(() => null);

  const revisions: SyllabusRevision[] = [];

  if (queue?.ok) {
    for (const item of queue.data.items) {
      revisions.push({
        id: item.id,
        course: `${item.courseCode} - ${item.courseTitle}`,
        faculty: item.facultyName,
        lastModified: item.submissionDate,
        status: "Pending Review",
        actionLabel: "Review",
        actionHref: `/program-chair/review-queue/${item.id}`,
      });
    }
  }

  const complianceStats = queue?.ok
    ? buildComplianceStats(queue.data.stats)
    : undefined;

  return (
    <AppPageShell>
      <ProgramChairDashboardAnimatedLayout
        repositoryCard={<CourseRepositoryCard />}
        complianceCard={<ProgramComplianceCard stats={complianceStats} />}
        facultyCard={<FacultySubmissionCard />}
        revisionsTable={<RecentRevisionsTable revisions={revisions} />}
      />
    </AppPageShell>
  );
}
