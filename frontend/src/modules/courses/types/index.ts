export type InstructorCourse = {
  id: string;
  courseCode: string;
  title: string;
  units: number;
  prerequisites?: string | null;
  courseDescription?: string | null;
  classes: { type: string; hours: number }[];
  programs: { id: string; name: string }[];
};

export type ProgramOption = {
  id: string;
  name: string;
};

/** Minimal row for prerequisite picker (course id + code + title). */
export type CoursePrerequisiteOption = Pick<
  InstructorCourse,
  "id" | "courseCode" | "title"
>;
