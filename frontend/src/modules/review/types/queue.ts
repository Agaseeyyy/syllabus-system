// Review queue status and item types for the pending approvals table.

export type ReviewQueueStatus =
  | "Pending Review"
  | "Re-submission"
  | "Revision Needed"
  | "Escalated"
  | "Approved";

export interface ReviewQueueItem {
  id: string;
  facultyName: string;
  facultyPosition?: string;
  facultyInitials: string;
  facultyImage?: string | null;
  courseCode: string;
  courseTitle: string;
  program?: string;
  submissionDate: string;
  submissionTime: string;
  status: ReviewQueueStatus;
}

/** Status tabs for the review queue, mirrored by the dean-staff print queue.
 * Lives here (not in the data module) so client components can import it
 * without pulling in the "server-only" fetcher. */
export const REVIEW_QUEUE_STATUS_TABS = [
  { value: "pending", label: "Pending" },
  { value: "revision", label: "Revision Needed" },
  { value: "approved", label: "Approved" },
  { value: "all", label: "All" },
] as const;

export type ReviewStatusFilter =
  (typeof REVIEW_QUEUE_STATUS_TABS)[number]["value"];

export type ReviewQueueStatsData = {
  pendingCount: number;
  underRevisionCount: number;
  approvedYtdCount: number;
  draftCount: number;
};

/** Queue scope: which programs the chair is entitled to see. */
export type ReviewQueueScope = {
  type: string;
  unscoped: boolean;
  programNames: string[];
};

/** One server-paginated page of the review queue plus global status counts
 * for the filter tabs and stat cards. */
export type GetReviewQueueResult =
  | {
      ok: true;
      data: {
        items: ReviewQueueItem[];
        total: number;
        page: number;
        pageSize: number;
        stats: ReviewQueueStatsData;
        scope?: ReviewQueueScope;
      };
    }
  | { ok: false; error: string };

export type ReviewQueueQuery = {
  /** Tab filter: pending (default) | revision | approved | all. */
  status?: string;
  page?: number;
  pageSize?: number;
  /** Free-text search over course code/title/faculty name. */
  q?: string;
  /** Exact instructor-name filter (from ?faculty= links). */
  faculty?: string;
  /** Exact program-name filter (from the Program toolbar select). */
  program?: string;
  /** updatedAt sort direction, newest first by default. */
  sort?: "asc" | "desc";
};
