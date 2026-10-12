export type SemesterValue = "1st Semester" | "2nd Semester" | "Summer";

export type Course = {
  id: string;
  code: string;
  title: string;
  units: string;
  classes: string;
  curriculumId?: string | null;
  curriculumIds?: string[];
  curriculumSemesterById?: Record<string, string | null>;
  courseDescription?: string | null;
  locked?: boolean;
  creationDisabledReason?: string;
};

export type SyllabusDraftFormValues = {
  contents: import("./syllabus").SyllabusContents;
};
