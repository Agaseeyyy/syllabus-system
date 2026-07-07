import type { Metadata } from "next";

import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PendingApprovalsTable } from "@/modules/review/components/queue/pending-approvals-table";
import { ReviewQueueAnimatedLayout } from "@/modules/review/components/queue/review-queue-animated-layout";
import { ReviewQueueStats } from "@/modules/review/components/queue/review-queue-stats";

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
