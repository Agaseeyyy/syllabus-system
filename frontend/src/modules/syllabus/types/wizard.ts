export type Course = {
  id: string;
  code: string;
  title: string;
  units: string;
  classes: string;
  curriculumId?: string | null;
  courseDescription?: string | null;
  locked?: boolean;
};

export type SyllabusDraftFormValues = {
  contents: import("./syllabus").SyllabusContents;
};
