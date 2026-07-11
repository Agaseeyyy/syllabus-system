export type CurriculumOption = {
  id: string;
  name: string;
  programId?: string;
  program?: { id: string; name: string };
  _count?: { courses: number };
};

export type CurriculumEntry = {
  curriculumId: string;
  yearLevel: number[];
  semester: string;
  courseDescription?: string | null;
  prerequisites?: string | null;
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
  classes: { type: string; hours: number }[];
  curriculum: {
    id: string;
    curriculumId: string;
    yearLevel: number[];
    semester: string;
    courseDescription?: string | null;
    prerequisites?: string | null;
    curriculum?: {
      id: string;
      name: string;
      program?: { id: string; name: string };
    };
  }[];
};
