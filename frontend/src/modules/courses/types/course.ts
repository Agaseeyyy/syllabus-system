export type InstructorCourseCurriculum = {
  id: string;
  curriculumId: string;
  courseId: string;
  yearLevel: number[];
  semester: string;
  courseDescription: string | null;
  prerequisites?: string | null;
  corequisites?: string | null;
  curriculum: {
    id: string;
    name: string;
    program?: { id: string; name: string } | null;
  };
  instructors: { id: string; name: string; email: string }[];
};

export type InstructorCourse = {
  id: string;
  courseCode: string;
  title: string;
  units: number;
  classes: { type: string; hours: number }[];
  curriculum: InstructorCourseCurriculum[];
};

export type ProgramOption = {
  id: string;
  name: string;
};
