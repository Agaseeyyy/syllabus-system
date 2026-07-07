export type InstructorSyllabusStatus =
  | "PENDING"
  | "DRAFT"
  | "REVISION"
  | "APPROVED";

export type InstructorSyllabus = {
  id: string;
  status: InstructorSyllabusStatus;
  updatedAt: string;
  academicYear: string;
  semester: string;
  yearLevel: number;
  courses: {
    courseCode: string;
    title: string;
  };
  programs: [
    {
      id: string;
      name: string;
    },
  ];
};
