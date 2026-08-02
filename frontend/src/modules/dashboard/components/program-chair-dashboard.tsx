import { AppPageShell } from "@/shared/components/layouts/app-page-shell";

import { CourseRepositoryCard } from "@/modules/dashboard/components/course-repository-card";
import { FacultySubmissionCard } from "@/modules/dashboard/components/faculty-submission-card";
import { ProgramChairDashboardAnimatedLayout } from "@/modules/dashboard/components/program-chair-dashboard-animated-layout";
import { ProgramChairDashboardCard } from "@/modules/dashboard/components/program-chair-dashboard-card";
import { ProgramComplianceCard } from "@/modules/dashboard/components/program-compliance-card";
import { RecentRevisionsTable } from "@/modules/dashboard/components/recent-revisions-table";
import type { SyllabusRevision } from "@/modules/dashboard/components/recent-revisions-table/columns";
import { getReviewQueue } from "@/modules/review/data/get-review-queue";
import { getRepositoryItems } from "@/modules/repository/data/get-repository-items";

export default async function ProgramChairDashboard() {
  const [queue, repository] = await Promise.all([
    getReviewQueue().catch(() => null),
    getRepositoryItems().catch(() => null),
  ]);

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

  if (repository?.ok) {
    for (const item of repository.data.items.slice(0, 5)) {
      revisions.push({
        id: item.id,
        course: `${item.courseCode} - ${item.title}`,
        faculty: item.instructors[0]?.name ?? "Unknown Faculty",
        lastModified: item.academicYear,
        status: "Approved",
        actionLabel: "View",
        actionHref: "/program-chair/repository",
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
