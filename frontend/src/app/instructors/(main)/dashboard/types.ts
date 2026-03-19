// ─── Dashboard types ──────────────────────────────────────────────────────────

export type SyllabiStatus =
  | "Draft"
  | "Pending Review"
  | "Approved"
  | "Revision Needed";

export type SyllabiCard = {
  id: string;
  courseCode: string;
  courseTitle: string;
  updatedAt: string;
  completion: number;
  status: SyllabiStatus;
  /** Color accent key used for the course code badge and progress bar */
  color:
    | "primary"
    | "chart-1"
    | "chart-2"
    | "chart-3"
    | "chart-4"
    | "secondary"
    | "destructive";
};

export type TabCounts = {
  drafts: number;
  pending: number;
};
