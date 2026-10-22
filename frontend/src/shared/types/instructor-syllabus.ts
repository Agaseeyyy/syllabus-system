export type InstructorSyllabusStatus =
  | "PENDING"
  | "DRAFT"
  | "REVISION"
  | "APPROVED";

export type InstructorSyllabus = {
  id: string;
  creatorId: string | null;
  status: InstructorSyllabusStatus;
  updatedAt: string;
  archived: boolean | null;
  academicYear: string;
  semester: string;
  yearLevel: number;
  courses: {
    id: string;
    courseCode: string;
    title: string;
  };
  programs: {
    id: string;
    name: string;
  }[];
  curriculum: {
    id: string;
    name: string;
  } | null;
  instructors: {
    id: string;
    name: string;
    image?: string | null;
  }[];
};
