import type { Metadata } from "next";

import { AppPageShell } from "@/shared/components/app-page-shell";
import { PendingApprovalsTable } from "@/modules/review/components/queue/PendingApprovalsTable";
import { ReviewQueueAnimatedLayout } from "@/modules/review/components/queue/ReviewQueueAnimatedLayout";
import { ReviewQueueStats } from "@/modules/review/components/queue/ReviewQueueStats";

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
