import type { SyllabusCourseMetadata } from "@/shared/types/syllabus";

export type Repository = {
  id: string;
  createdAt: string;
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
  createdAt: string;
  courseCode: string;
  title: string;
  semester: string;
  academicYear: string;
  archived: boolean | null;
  status: "Archived" | "Checked";
  programs: Repository["programs"];
  instructors: {
    id: string;
    name: string;
    image?: string | null;
    instructorInitials: string;
    instructorColor: "primary" | "chart-2" | "chart-3" | "chart-4";
  }[];
};