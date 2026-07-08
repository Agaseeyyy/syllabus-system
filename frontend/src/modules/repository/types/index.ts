import type { SyllabusCourseMetadata } from "@/modules/syllabus/types/syllabus";

export type Repository = {
  id: string;
  repositoryId?: string;
  courseCode: string;
  title: string;
  semester: string;
  academicYear: string;
  yearLevel: number;
  course: SyllabusCourseMetadata;
  buffer:
    | {
        data: ArrayLike<number>;
      }
    | ArrayLike<number>;
  archived: boolean | null;
  deprecated: boolean | null;
  instructors: {
    id: string;
    name: string;
    image?: string | null;
  }[];
  programs: {
    id: string;
    name: string;
  }[];
};

export type RepositoryItem = {
  id: string;
  courseCode: string;
  title: string;
  semester: string;
  academicYear: string;
  archived: boolean | null;
  deprecated: boolean | null;
  status: "Deprecated" | "Archived" | "Finalized";
  programs: Repository["programs"];
  instructors: {
    id: string;
    name: string;
    image?: string | null;
    instructorInitials: string;
    instructorColor: "primary" | "chart-2" | "chart-3" | "chart-4";
  }[];
};
