import "server-only";

import { cache } from "react";
import { cacheTag } from "next/cache";
import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { InstructorSyllabus } from "@/modules/syllabus/types/instructor-syllabus";
import { API_BASE_URL } from "@/shared/lib/api";
import type { ApiResult } from "@/shared/lib/fetch-result";

export type GetSyllabusListResult = ApiResult<InstructorSyllabus[]>;

/**
 * Tagged cache boundary for the syllabus listing. `"use cache"` scopes cannot
 * call `headers()`, so the session cookie is passed in as part of the cache
 * key (same pattern as the templates loader); the unauth redirect stays
 * outside the cached scope in `getSyllabusList`. Syllabus writes bust the
 * "syllabus" tag via `updateTag` in the mutate actions.
 */
async function fetchSyllabusList(
  cookie: string,
  includeArchived: boolean,
): Promise<GetSyllabusListResult> {
  "use cache";
  cacheTag("syllabus");

  try {
    const res = await fetch(
      `${API_BASE_URL}/v1/syllabus${includeArchived ? "?includeArchived=true" : ""}`,
      { headers: { cookie } },
    );

    if (!res.ok) {
      return {
        ok: false,
        error: `Failed to fetch syllabus list: ${res.statusText}`,
      };
    }

    return { ok: true, data: (await res.json()) as InstructorSyllabus[] };
  } catch (err) {
    console.error(err);
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
}

/**
 * Lists the instructor's syllabi for the syllabi list page. Cached per session
 * cookie and archived flag; busted by `updateTag("syllabus")` in the actions.
 *
 * @param includeArchived Also return rows that are closed terms or repository
 *   copies. The course page needs them to show work that is already finished.
 */
export const getSyllabusList = cache(
  async (includeArchived = false): Promise<GetSyllabusListResult> => {
    // Redirects when there is no session.
    await requireUser();
    const cookie = (await headers()).get("cookie") ?? "";
    return fetchSyllabusList(cookie, includeArchived);
  },
);
