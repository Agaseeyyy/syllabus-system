/** PC approval state; mirrors the backend ReviewStatus enum. */
export type ApprovalStatus = "PENDING" | "APPROVED";

export type CurriculumOption = {
  id: string;
  name: string;
  programId: string;
  program?: { id: string; name: string };
  _count?: { courses: number };
  status: ApprovalStatus;
  /** The creator of a pending row; null for pre-approval and staff-created rows. */
  createdById: string | null;
};

/** Course entry as the curriculum edit dialog expects it. */
export type CurriculumEditEntry = {
  courseId: string;
  yearLevel: number[];
  semester: string;
  courseDescription?: string | null;
  prerequisites?: string | null;
  corequisites?: string | null;
};

/** Curriculum row enriched with its course entries for the edit dialog. */
export type CurriculumEditTarget = CurriculumOption & {
  entries: CurriculumEditEntry[];
};

export type CurriculumEntry = {
  curriculumId: string;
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

export type AdminCourse = {
  id: string;
  courseCode: string;
  title: string;
  units: number;
  status: ApprovalStatus;
  /** The creator of a pending row; null for pre-approval and staff-created rows. */
  createdById: string | null;
  classes: { type: string; hours: number }[];
  curriculum: {
    id: string;
    curriculumId: string;
    yearLevel: number[];
    semester: string;
    courseDescription?: string | null;
    prerequisites?: string | null;
    corequisites?: string | null;
    curriculum?: {
      id: string;
      name: string;
      program?: { id: string; name: string };
    };
    /** The roster the backend serialises for every placement it returns. */
    instructors?: { id: string; name: string; email?: string }[];
  }[];
};
