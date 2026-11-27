export type SemesterValue = "1st Semester" | "2nd Semester" | "Summer";

export type Course = {
  id: string;
  code: string;
  title: string;
  units: string;
  classes: string;
  programId?: string | null;
  programIds?: string[];
  programSemesterById?: Record<string, string | null>;
  courseDescription?: string | null;
  locked?: boolean;
  creationDisabledReason?: string;
};

export type SyllabusDraftFormValues = {
  contents: import("./syllabus").SyllabusContents;
};
