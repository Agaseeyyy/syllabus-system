import type { Metadata } from "next";
import { Suspense } from "react";

import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { PendingApprovalsTable } from "@/modules/review/components/queue/pending-approvals-table";
import { ReviewQueueAnimatedLayout } from "@/modules/review/components/queue/review-queue-animated-layout";
import { ReviewQueueStats } from "@/modules/review/components/queue/review-queue-stats";
import { ReviewQueueSkeleton } from "@/modules/review/components/queue/review-queue-skeleton";
import { getReviewQueue } from "@/modules/review/data/get-review-queue";

export const metadata: Metadata = {
  title: "Review Queue | Program Chair",
  description:
    "Manage syllabus approvals and feedback from faculty submissions.",
};

export default function ReviewQueuePage({
  searchParams,
}: {
  searchParams: Promise<{ faculty?: string }>;
}) {
  return (
    <AppPageShell>
      <Suspense fallback={<ReviewQueueSkeleton />}>
        <ReviewQueueContent searchParams={searchParams} />
      </Suspense>
    </AppPageShell>
  );
}

async function ReviewQueueContent({
  searchParams,
}: {
  searchParams: Promise<{ faculty?: string }>;
}) {
  const { faculty } = await searchParams;
  const result = await getReviewQueue();

  if (!result.ok) {
    return (
      <ReviewQueueAnimatedLayout
        stats={<ReviewQueueStats />}
        table={
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <p className="text-sm font-medium text-destructive">
              Failed to load review queue
            </p>
            <p className="text-xs text-muted-foreground">
              {result.error ?? "An unexpected error occurred. Please try again."}
            </p>
          </div>
        }
      />
    );
  }

  const { items, stats } = result.data;

  const facultyFilter = faculty?.trim() || null;
  const filteredItems = facultyFilter
    ? items.filter(
        (item) => item.facultyName.toLowerCase() === facultyFilter.toLowerCase(),
      )
    : items;

  return (
    <ReviewQueueAnimatedLayout
      stats={
        <ReviewQueueStats
          pendingCount={stats.pendingCount}
          approvedYtdCount={stats.approvedYtdCount}
        />
      }
      table={
        <PendingApprovalsTable
          items={filteredItems}
          newCount={filteredItems.length}
          facultyFilter={facultyFilter}
        />
      }
    />
  );
}
