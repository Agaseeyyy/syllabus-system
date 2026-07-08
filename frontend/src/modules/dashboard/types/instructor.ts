export type { SyllabiStatus, SyllabiCard, TabCounts } from "@/shared/types/dashboard";

export type Syllabus = {
  id: string;
  status: "PENDING" | "DRAFT" | "REVISION" | "APPROVED";
  updatedAt: string;
  courseCode: string;
  title: string;
  completionPercentage: number;
};
