import { type ReviewStatusFilter } from "@/modules/review/types/queue";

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

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) {
    if (value) params.set(key, value);
  }
  const qs = params.toString();
  return qs ? `${REVIEW_QUEUE_BASE_PATH}?${qs}` : REVIEW_QUEUE_BASE_PATH;
}
