export type SyllabiStatus =
  | "Draft"
  | "Pending Review"
  | "Approved"
  | "Revision Needed";

export type Syllabus = {
  id: string;
  status: "PENDING" | "DRAFT" | "REVISION" | "APPROVED";
  updatedAt: string;
  courseCode: string;
  title: string;
  completionPercentage: number;
};

export type SyllabiCard = {
  id: string;
  courseCode: string;
  title: string;
  updatedAt: string;
  completion: number;
  status: SyllabiStatus;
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
