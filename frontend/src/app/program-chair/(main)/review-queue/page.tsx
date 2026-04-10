import { Metadata } from "next";
import { ReviewQueueStats } from "./components/ReviewQueueStats";
import { PendingApprovalsTable } from "./components/PendingApprovalsTable";
import { ReviewQueueAnimatedLayout } from "./components/ReviewQueueAnimatedLayout";

export const metadata: Metadata = {
  title: "Review Queue | Program Chair",
  description:
    "Manage syllabus approvals and feedback from faculty submissions.",
};

export default function ReviewQueuePage() {
  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <ReviewQueueAnimatedLayout
          stats={<ReviewQueueStats />}
          table={<PendingApprovalsTable />}
        />
      </div>
    </div>
  );
}
