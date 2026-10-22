import type {
  InstructorSyllabus,
  InstructorSyllabusStatus,
} from "./instructor-syllabus";

export type SyllabiScope = "mine" | "all";
export type SyllabiStatusFilter = InstructorSyllabusStatus | "all";

export const SYLLABI_DEFAULT_SORT = "lastModified:desc";

export const SYLLABI_SORT_FIELDS = [
  "courseCode",
  "courseTitle",
  "semester",
  "lastModified",
] as const;

export type SyllabiSortField = (typeof SYLLABI_SORT_FIELDS)[number];

export const SYLLABI_STATUS_VALUES = [
  "PENDING",
  "DRAFT",
  "REVISION",
  "APPROVED",
] as const satisfies readonly InstructorSyllabusStatus[];

export type SyllabiListQuery = {
  scope: SyllabiScope;
  q?: string;
  status?: InstructorSyllabusStatus;
  academicYear?: string;
  semester?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
};

/** Effective filter state after settings defaults are applied; "all" keeps
 * the explicit "no filter" choice distinct from an omitted URL param. */
export type SyllabiListState = {
  scope: SyllabiScope;
  q: string;
  status: SyllabiStatusFilter;
  academicYear: string;
  semester: string;
  sort: string;
};

export type SyllabiListPageData = {
  syllabi: InstructorSyllabus[];
  total: number;
  page: number;
  pageSize: number;
  counts: { mine: number; all: number };
  academicYears: string[];
  semesters: string[];
};
