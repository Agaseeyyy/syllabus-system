export type InstructorCourseCurriculum = {
  id: string;
  curriculumId: string;
  courseId: string;
  yearLevel: number[];
  semester: string;
  courseDescription: string | null;
  curriculum: { id: string; name: string };
  instructors: { id: string; name: string; email: string }[];
};

export type InstructorCourse = {
  id: string;
  courseCode: string;
  title: string;
  units: number;
  prerequisites?: string | null;
  courseDescription?: string | null;
  classes: { type: string; hours: number }[];
  programs: { id: string; name: string }[];
  curriculum: InstructorCourseCurriculum[];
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
