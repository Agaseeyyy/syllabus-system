import { type ReviewStatusFilter } from "@/modules/review/types/queue";
import { buildQueueHref } from "@/shared/lib/queue-href";

export const REVIEW_QUEUE_BASE_PATH = "/program-chair/review-queue";

/**
 * Merges the current review-queue filters with overrides and returns the
 * target URL. Shared by the server header (tabs) and the client table
 * (toolbar/pagination) so every link carries the same filter state.
 * Filter changes drop `page` to reset to the first page.
 */
export function buildReviewQueueHref(
  current: {
    query: string;
    sort: "asc" | "desc";
    facultyFilter?: string | null;
    programFilter?: string | null;
    statusFilter?: ReviewStatusFilter;
  },
  overrides: Record<string, string | undefined> = {},
): string {
  const merged: Record<string, string | undefined> = {
    q: current.query || undefined,
    sort: current.sort !== "desc" ? current.sort : undefined,
    faculty: current.facultyFilter ?? undefined,
    program: current.programFilter ?? undefined,
    status:
      current.statusFilter && current.statusFilter !== "pending"
        ? current.statusFilter
        : undefined,
    ...overrides,
  };

  return buildQueueHref(REVIEW_QUEUE_BASE_PATH, merged);
}
