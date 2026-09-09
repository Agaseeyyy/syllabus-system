// Review queue status and item types for the pending approvals table.

export type ReviewQueueStatus =
  | "Pending Review"
  | "Re-submission"
  | "Escalated";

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

export type GetReviewQueueResult =
  | { ok: true; data: { items: ReviewQueueItem[]; stats: ReviewQueueStatsData } }
  | { ok: false; error: string };
