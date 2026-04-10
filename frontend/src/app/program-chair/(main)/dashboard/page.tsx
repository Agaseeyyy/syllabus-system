import { Metadata } from "next";
import { CourseRepositoryCard } from "./components/CourseRepositoryCard";
import { ProgramComplianceCard } from "./components/ProgramComplianceCard";
import { FacultySubmissionCard } from "./components/FacultySubmissionCard";
import { RecentRevisionsTable } from "./components/RecentRevisionsTable";
import { DashboardAnimatedLayout } from "./components/DashboardAnimatedLayout";
import { ProgramChairPageShell } from "@/components/program-chair-page-shell";

export const metadata: Metadata = {
  title: "Dashboard | Program Chair",
  description:
    "Overview of program compliance, faculty submissions, and recent syllabus revisions.",
};

export default function ProgramChairDashboardPage() {
  return (
    <ProgramChairPageShell>
      <DashboardAnimatedLayout
        repositoryCard={<CourseRepositoryCard />}
        complianceCard={<ProgramComplianceCard />}
        facultyCard={<FacultySubmissionCard />}
        revisionsTable={<RecentRevisionsTable />}
      />
    </ProgramChairPageShell>
  );
}
