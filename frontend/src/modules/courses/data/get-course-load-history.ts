import "server-only";

import { cache } from "react";

import { ROLES } from "@/shared/constants/roles";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";
import { fetchResult, type ApiResult } from "@/shared/lib/fetch-result";
import { buildQuery } from "@/shared/utils/query-string";
import type { CourseLoadHistoryPage } from "@/modules/courses/types/course-load-history";

export const COURSE_LOAD_HISTORY_PAGE_SIZE = 25;

export type CourseLoadHistoryQuery = {
  academicYear?: string;
  semester?: string;
  programId?: string;
  q?: string;
  page?: number;
  pageSize?: number;
};

export type GetCourseLoadHistoryResult = ApiResult<CourseLoadHistoryPage>;

async function fetchCourseLoadHistory(
  query: CourseLoadHistoryQuery,
): Promise<GetCourseLoadHistoryResult> {
  await requireUser([ROLES.ADMIN, ROLES.PC]);

  const params = buildQuery({
    academicYear: query.academicYear,
    semester: query.semester,
    programId: query.programId,
    q: query.q,
    page: query.page,
    pageSize: query.pageSize ?? COURSE_LOAD_HISTORY_PAGE_SIZE,
  });

  return fetchResult<CourseLoadHistoryPage>(
    `${API_BASE_URL}/v1/course-load-history${params ? `?${params}` : ""}`,
    "course load history",
  );
}

export const getCourseLoadHistory = cache(fetchCourseLoadHistory);
