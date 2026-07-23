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
  courseCode: string;
  courseTitle: string;
  submissionDate: string;
  submissionTime: string;
  status: ReviewQueueStatus;
}