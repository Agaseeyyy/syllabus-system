import { Metadata } from "next";
import { CourseRepositoryCard } from "./components/CourseRepositoryCard";
import { ProgramComplianceCard } from "./components/ProgramComplianceCard";
import { FacultySubmissionCard } from "./components/FacultySubmissionCard";
import { RecentRevisionsTable } from "./components/RecentRevisionsTable";
import { DashboardAnimatedLayout } from "./components/DashboardAnimatedLayout";

export const metadata: Metadata = {
  title: "Dashboard | Program Chair",
  description:
    "Overview of program compliance, faculty submissions, and recent syllabus revisions.",
};

export default function ProgramChairDashboardPage() {
  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <DashboardAnimatedLayout
          repositoryCard={<CourseRepositoryCard />}
          complianceCard={<ProgramComplianceCard />}
          facultyCard={<FacultySubmissionCard />}
          revisionsTable={<RecentRevisionsTable />}
        />
      </div>
    </div>
  );
}
