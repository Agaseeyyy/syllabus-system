import { Metadata } from "next";
import { ReviewQueueStats } from "./components/ReviewQueueStats";
import { PendingApprovalsTable } from "./components/PendingApprovalsTable";
import { ReviewQueueAnimatedLayout } from "./components/ReviewQueueAnimatedLayout";
import { ProgramChairPageShell } from "@/components/program-chair-page-shell";

export const metadata: Metadata = {
  title: "Review Queue | Program Chair",
  description:
    "Manage syllabus approvals and feedback from faculty submissions.",
};

export default function ReviewQueuePage() {
  return (
    <ProgramChairPageShell>
      <ReviewQueueAnimatedLayout
        stats={<ReviewQueueStats />}
        table={<PendingApprovalsTable />}
      />
    </ProgramChairPageShell>
  );
}
