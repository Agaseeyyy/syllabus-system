import "server-only";

import { cache } from "react";
import { cacheTag } from "next/cache";
import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import type { ApiResult } from "@/shared/lib/fetch-result";
import type { CourseOption } from "@/modules/courses/components/curriculum-course-picker";

export type GetCourseOptionsResult = ApiResult<CourseOption[]>;

/**
 * Fetches every course as an id/code/title triple for the drawer pickers.
 * Deliberately unpaginated: a prerequisite picker that only knew the current
 * page could not express "pick any course".
 */
async function fetchCourseOptions(
  cookie: string,
): Promise<GetCourseOptionsResult> {
  "use cache";
  cacheTag("courses");

  try {
    const response = await fetch(`${API_BASE_URL}/v1/courses/options`, {
      headers: { cookie },
    });

    if (!response.ok) {
      return {
        ok: false,
        error: `Failed to fetch course options: ${response.statusText}`,
      };
    }

    const body = (await response.json()) as { courses: CourseOption[] };
    return { ok: true, data: body.courses };
  } catch (err) {
    console.error(err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export const getCourseOptions = cache(
  async (): Promise<GetCourseOptionsResult> => {
    // Redirects when there is no session.
    await requireUser();
    const cookie = (await headers()).get("cookie") ?? "";
    return fetchCourseOptions(cookie);
  },
);
