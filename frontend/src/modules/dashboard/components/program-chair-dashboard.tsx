import { AppPageShell } from "@/shared/components/layouts/app-page-shell";

import { CourseRepositoryCard } from "@/modules/dashboard/components/course-repository-card";
import { FacultySubmissionCard } from "@/modules/dashboard/components/faculty-submission-card";
import { ProgramChairDashboardAnimatedLayout } from "@/modules/dashboard/components/program-chair-dashboard-animated-layout";
import { ProgramChairDashboardCard } from "@/modules/dashboard/components/program-chair-dashboard-card";
import { ProgramComplianceCard } from "@/modules/dashboard/components/program-compliance-card";
import { RecentRevisionsTable } from "@/modules/dashboard/components/recent-revisions-table";
import type { SyllabusRevision } from "@/modules/dashboard/components/recent-revisions-table/columns";
import { getReviewQueue } from "@/modules/review/data/get-review-queue";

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

  return (
    <AppPageShell>
      <ProgramChairDashboardAnimatedLayout
        repositoryCard={<CourseRepositoryCard />}
        complianceCard={<ProgramComplianceCard />}
        facultyCard={<FacultySubmissionCard />}
        revisionsTable={<RecentRevisionsTable revisions={revisions} />}
      />
    </AppPageShell>
  );
}
