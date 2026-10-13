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
  status: "In Repository" | "Checked";
  programs: Repository["programs"];
  instructors: {
    id: string;
    name: string;
    image?: string | null;
    instructorInitials: string;
    instructorColor: "primary" | "chart-2" | "chart-3" | "chart-4";
  }[];
};

export type PaginatedRepositoryResult = {
  items: Repository[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
};

export type PaginatedRepositoryItemsResult = {
  items: RepositoryItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
};

export type RepositoryFacets = {
  academicYears: string[];
  programs: string[];
  instructors: string[];
};

export type RepositoryQueryParams = {
  page?: number;
  limit?: number;
  search?: string;
  academicYear?: string;
  program?: string;
  instructor?: string;
  sortBy?: "newest" | "oldest";
  courseCode?: string;
  excludeId?: string;
  paginate?: boolean;
};
