import { AppPageShell } from "@/shared/components/layouts/app-page-shell";

import { CourseRepositoryCard } from "@/modules/dashboard/components/course-repository-card";
import { FacultySubmissionCard } from "@/modules/dashboard/components/faculty-submission-card";
import { ProgramChairDashboardAnimatedLayout } from "@/modules/dashboard/components/program-chair-dashboard-animated-layout";
import { ProgramChairDashboardCard } from "@/modules/dashboard/components/program-chair-dashboard-card";
import { ProgramComplianceCard } from "@/modules/dashboard/components/program-compliance-card";
import { RecentRevisionsTable } from "@/modules/dashboard/components/recent-revisions-table";

export default function ProgramChairDashboard() {
  return (
    <AppPageShell>
      <ProgramChairDashboardAnimatedLayout
        repositoryCard={<CourseRepositoryCard />}
        complianceCard={<ProgramComplianceCard />}
        facultyCard={<FacultySubmissionCard />}
        revisionsTable={<RecentRevisionsTable />}
      />
    </AppPageShell>
  );
}
