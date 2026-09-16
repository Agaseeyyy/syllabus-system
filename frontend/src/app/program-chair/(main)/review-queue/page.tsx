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

const QUEUE_PAGE_SIZE = 10;
const STATUS_FILTERS = ["pending", "revision", "approved", "all"] as const;

type ReviewQueueSearchParams = {
  faculty?: string;
  program?: string;
  status?: string;
  q?: string;
  sort?: string;
  page?: string;
};

export default function ReviewQueuePage({
  searchParams,
}: {
  searchParams: Promise<ReviewQueueSearchParams>;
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
  searchParams: Promise<ReviewQueueSearchParams>;
}) {
  const { faculty, program, status, q, sort, page } = await searchParams;
  const statusFilter = (STATUS_FILTERS as readonly string[]).includes(
    status ?? "",
  )
    ? (status as (typeof STATUS_FILTERS)[number])
    : "pending";
  const pageIndex = Math.max(1, Number.parseInt(page ?? "1", 10) || 1);

  // Server-driven: the DB filters, sorts, and paginates; each visit loads one
  // page of rows plus the status counts for the tabs and stat cards.
  const result = await getReviewQueue({
    status: statusFilter,
    page: pageIndex,
    pageSize: QUEUE_PAGE_SIZE,
    q: q?.trim() || undefined,
    faculty: faculty?.trim() || undefined,
    program: program?.trim() || undefined,
    sort: sort === "asc" ? "asc" : "desc",
  });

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

  const { items, total, pageSize, stats, scope } = result.data;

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
          items={items}
          total={total}
          page={pageIndex}
          pageSize={pageSize}
          statusFilter={statusFilter}
          query={q?.trim() ?? ""}
          sort={sort === "asc" ? "asc" : "desc"}
          facultyFilter={faculty?.trim() || null}
          programFilter={program?.trim() || null}
          stats={stats}
          scope={scope}
        />
      }
    />
  );
}
