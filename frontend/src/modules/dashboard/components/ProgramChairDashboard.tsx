import { AppPageShell } from "@/shared/components/app-page-shell";

import { CourseRepositoryCard } from "@/modules/dashboard/components/CourseRepositoryCard";
import { FacultySubmissionCard } from "@/modules/dashboard/components/FacultySubmissionCard";
import { ProgramChairDashboardAnimatedLayout } from "@/modules/dashboard/components/ProgramChairDashboardAnimatedLayout";
import { ProgramChairDashboardCard } from "@/modules/dashboard/components/ProgramChairDashboardCard";
import { ProgramComplianceCard } from "@/modules/dashboard/components/ProgramComplianceCard";
import { RecentRevisionsTable } from "@/modules/dashboard/components/RecentRevisionsTable";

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
