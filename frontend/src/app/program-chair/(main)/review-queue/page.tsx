import { Metadata } from "next";
import { ReviewQueueStats } from "./components/ReviewQueueStats";
import { PendingApprovalsTable } from "./components/PendingApprovalsTable";
import { ReviewQueueAnimatedLayout } from "./components/ReviewQueueAnimatedLayout";
import { AppPageShell } from "@/components/app-page-shell";

export const metadata: Metadata = {
  title: "Review Queue | Program Chair",
  description:
    "Manage syllabus approvals and feedback from faculty submissions.",
};

export default function ReviewQueuePage() {
  return (
    <AppPageShell>
      <ReviewQueueAnimatedLayout
        stats={<ReviewQueueStats />}
        table={<PendingApprovalsTable />}
      />
    </AppPageShell>
  );
}
