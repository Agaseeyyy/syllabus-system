import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { ProgramChairDashboardAnimatedLayout } from "@/modules/dashboard/components/program-chair-dashboard-animated-layout";
import { CourseRepositoryCard } from "@/modules/dashboard/components/course-repository-card";
import { ProgramComplianceCard } from "@/modules/dashboard/components/program-compliance-card";
import { FacultySubmissionCard } from "@/modules/dashboard/components/faculty-submission-card";
import { RecentRevisionsTable } from "@/modules/dashboard/components/recent-revisions-table";

const placeholderFaculty = Array.from({ length: 4 }, (_, i) => ({
  id: `loading-${i}`,
  name: "Jane Doe",
  initials: "JD",
  coursesAssigned: 3,
  submissionPercentage: 50,
}));

const placeholderRevisions = Array.from({ length: 5 }, (_, i) => ({
  id: `loading-${i}`,
  course: "IT 101",
  faculty: "Jane Doe",
  lastModified: "Aug 04, 2026",
  status: "Pending Review" as const,
  actionLabel: "Review",
  actionHref: "#",
}));

export default function ProgramChairDashboardLoading() {
  return (
    <AppPageShell>
      <PhantomSkeleton>
        <ProgramChairDashboardAnimatedLayout
          repositoryCard={<CourseRepositoryCard />}
          complianceCard={<ProgramComplianceCard />}
          facultyCard={<FacultySubmissionCard faculty={placeholderFaculty} />}
          revisionsTable={<RecentRevisionsTable revisions={placeholderRevisions} />}
        />
      </PhantomSkeleton>
    </AppPageShell>
  );
}
