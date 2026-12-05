export type ProgramPlanOption = {
  id: string;
  name: string;
  programId: string;
  program?: { id: string; name: string };
  _count?: { programCourses: number };
};

/** Course entry as the program plan edit dialog expects it. */
export type ProgramCourseEditEntry = {
  courseId: string;
  yearLevel: number[];
  semester: string;
  courseDescription?: string | null;
  prerequisites?: string | null;
  corequisites?: string | null;
};

/** Program row enriched with its course entries for the edit dialog. */
export type ProgramPlanEditTarget = ProgramPlanOption & {
  entries: ProgramCourseEditEntry[];
};

export type ProgramPlanEntry = {
  programId: string;
  yearLevel: number[];
  semester: string;
  courseDescription?: string | null;
  prerequisites?: string | null;
  corequisites?: string | null;
};

export type InstructorOption = {
  id: string;
  name: string;
  email: string;
  role: string;
};

export type SyllabusLock = {
  id: string;
  status: "PENDING" | "APPROVED";
};

export type AdminCourse = {
  id: string;
  courseCode: string;
  title: string;
  units: number;
  classes: { type: string; hours: number }[];
  /** Present on catalog rows; null when the course has no submitted syllabus. */
  syllabusLock?: SyllabusLock | null;
  programCourses: {
    id: string;
    programId: string;
    yearLevel: number[];
    semester: string;
    courseDescription?: string | null;
    prerequisites?: string | null;
    corequisites?: string | null;
    program?: {
      id: string;
      name: string;
      program?: { id: string; name: string };
    };
    /** The roster the backend serialises for every placement it returns. */
    instructors?: { id: string; name: string; email?: string }[];
  }[];
};

export type CourseSyllabusActions = {
  createHref?: string;
  viewHref?: string;
};
