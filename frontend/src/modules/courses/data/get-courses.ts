import "server-only";

import { cache } from "react";
import { cacheTag } from "next/cache";
import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import type { ApiResult } from "@/shared/lib/fetch-result";
import type { AdminCourse } from "@/modules/courses/types/curriculum";

/** One page of rows for both the table and the card grid. */
export const COURSES_PAGE_SIZE = 9;

export type CoursesQuery = {
  q?: string;
  curriculumId?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
  /** The server treats only `"1"` as on, so an off state is sent explicitly. */
  mine?: "1" | "0";
  /** Review-status filter; the backend ignores anything outside PENDING/APPROVED. */
  status?: string;
};

export type CoursesPage = {
  courses: AdminCourse[];
  total: number;
  page: number;
  pageSize: number;
  stats: { unassigned: number };
};

export type GetCoursesResult = ApiResult<CoursesPage>;

/**
 * Serialises the params into the cached function's cache key. A key built from
 * the cookie alone would answer page 1 for every `?page=`.
 */
function toQueryString({
  q,
  curriculumId,
  sort,
  page,
  pageSize,
  mine,
  status,
}: CoursesQuery): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (curriculumId) params.set("curriculumId", curriculumId);
  if (sort) params.set("sort", sort);
  if (page) params.set("page", String(page));
  if (pageSize) params.set("pageSize", String(pageSize));
  if (mine) params.set("mine", mine);
  if (status) params.set("status", status);
  return params.toString();
}

/**
 * Fetches one page of courses with the server-side search, filter, sort and
 * pagination params applied. Course and curriculum writes invalidate it through
 * `updateTag("courses")` in the courses revalidation helpers.
 */
async function fetchCourses(
  cookie: string,
  queryString: string,
): Promise<GetCoursesResult> {
  "use cache";
  cacheTag("courses");

  try {
    const url = `${API_BASE_URL}/v1/courses${queryString ? `?${queryString}` : ""}`;
    const response = await fetch(url, { headers: { cookie } });

    if (!response.ok) {
      return {
        ok: false,
        error: `Failed to fetch courses: ${response.statusText}`,
      };
    }

    return { ok: true, data: (await response.json()) as CoursesPage };
  } catch (err) {
    console.error(err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export const getCourses = cache(
  async (query: CoursesQuery): Promise<GetCoursesResult> => {
    // Redirects when there is no session.
    await requireUser();
    const cookie = (await headers()).get("cookie") ?? "";
    return fetchCourses(cookie, toQueryString(query));
  },
);
