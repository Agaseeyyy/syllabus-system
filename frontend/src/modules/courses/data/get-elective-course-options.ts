import "server-only";

import { cache } from "react";
import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import type { ApiResult } from "@/shared/lib/fetch-result";
import type { CourseOption } from "@/modules/courses/components/program-course-picker";

export type GetElectiveCourseOptionsResult = ApiResult<CourseOption[]>;

/**
 * The whole catalog, not the PC's placed courses. A manual course loses its
 * placement on a full sync, and the scoped course list then hides it — but it
 * is still the course an elective slot should point at.
 */
async function fetchElectiveCourseOptions(
  cookie: string,
  programId: string,
): Promise<GetElectiveCourseOptionsResult> {
  try {
    const response = await fetch(
      `${API_BASE_URL}/v1/program-plans/${encodeURIComponent(programId)}/elective-courses`,
      { headers: { cookie } },
    );

    if (!response.ok) {
      return {
        ok: false,
        error: `Failed to fetch elective courses: ${response.statusText}`,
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

export const getElectiveCourseOptions = cache(
  async (programId: string): Promise<GetElectiveCourseOptionsResult> => {
    // Redirects when there is no session.
    await requireUser();
    const cookie = (await headers()).get("cookie") ?? "";
    return fetchElectiveCourseOptions(cookie, programId);
  },
);
