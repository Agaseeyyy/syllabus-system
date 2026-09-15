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
  submissionDate: string;
  submissionTime: string;
  status: ReviewQueueStatus;
}

export type ReviewQueueStatsData = {
  pendingCount: number;
  underRevisionCount: number;
  approvedYtdCount: number;
  draftCount: number;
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
  /** updatedAt sort direction, newest first by default. */
  sort?: "asc" | "desc";
};
