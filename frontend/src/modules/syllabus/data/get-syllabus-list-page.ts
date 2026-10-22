import "server-only";

import { cache } from "react";
import { cacheTag } from "next/cache";
import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { buildQuery } from "@/shared/utils/query-string";
import type { ApiResult } from "@/shared/lib/fetch-result";
import type {
  SyllabiListPageData,
  SyllabiListQuery,
} from "@/modules/syllabus/types/syllabi-list";

/** One page for the syllabi table; the previous fixed table size. */
export const SYLLABI_LIST_PAGE_SIZE = 8;

export type GetSyllabusListPageResult = ApiResult<SyllabiListPageData>;

/**
 * Tagged cache boundary for the server-driven list. Every filter, sort, and
 * page value is part of the cache key; `updateTag("syllabus")` in the syllabus
 * mutations busts the entry for all roles.
 */
async function fetchSyllabusListPage(
  cookie: string,
  queryString: string,
): Promise<GetSyllabusListPageResult> {
  "use cache";
  cacheTag("syllabus");

  try {
    const response = await fetch(
      `${API_BASE_URL}/v1/syllabus${queryString ? `?${queryString}` : ""}`,
      { headers: { cookie } },
    );

    if (!response.ok) {
      return {
        ok: false,
        error: `Failed to fetch syllabi: ${response.statusText}`,
      };
    }

    return { ok: true, data: (await response.json()) as SyllabiListPageData };
  } catch (err) {
    console.error(err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export const getSyllabusListPage = cache(
  async (query: SyllabiListQuery): Promise<GetSyllabusListPageResult> => {
    // Redirects when there is no session.
    await requireUser();
    const cookie = (await headers()).get("cookie") ?? "";
    const queryString = buildQuery({
      scope: query.scope,
      q: query.q?.trim(),
      status: query.status,
      academicYear: query.academicYear,
      semester: query.semester,
      sort: query.sort,
      page: query.page,
      pageSize: query.pageSize,
    });
    return fetchSyllabusListPage(cookie, queryString);
  },
);
