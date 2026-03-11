// ─── Shared types for the Create Syllabus wizard ─────────────────────────────

export type SemesterValue = "1st Semester" | "2nd Semester" | "Summer";

export type Course = {
  id: string;
  code: string;
  title: string;
  units: string;
  locked?: boolean;
};

export type AiFlags = {
  clo: boolean;
  matrix: boolean;
  refs: boolean;
};
