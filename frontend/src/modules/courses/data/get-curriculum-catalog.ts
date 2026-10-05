import "server-only";

import { cache } from "react";
import { cacheTag } from "next/cache";
import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import type { ApiResult } from "@/shared/lib/fetch-result";
import type {
  CurriculumEditEntry,
  CurriculumEditTarget,
} from "@/modules/courses/types/curriculum";

/** One page of rows for both the table and the card grid. */
export const CURRICULA_PAGE_SIZE = 9;

export type CurriculaQuery = {
  q?: string;
  programId?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
  /** Review-status filter; the backend ignores anything outside PENDING/APPROVED. */
  status?: string;
};

export type CurriculaPage = {
  curricula: CurriculumEditTarget[];
  total: number;
  page: number;
  pageSize: number;
};

export type GetCurriculumCatalogResult = ApiResult<CurriculaPage>;

/** The paginated endpoint returns placements under `courses`; the dialog reads `entries`. */
type CurriculumRow = Omit<CurriculumEditTarget, "entries"> & {
  courses: CurriculumEditEntry[];
};

/**
 * Serialises the params into the cached function's cache key. A key built from
 * the cookie alone would answer page 1 for every `?page=`.
 */
function toQueryString({
  q,
  programId,
  sort,
  page,
  pageSize,
  status,
}: CurriculaQuery): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (programId) params.set("programId", programId);
  if (sort) params.set("sort", sort);
  if (page) params.set("page", String(page));
  if (pageSize) params.set("pageSize", String(pageSize));
  if (status) params.set("status", status);
  return params.toString();
}

/**
 * Fetches one page of curricula with the server-side search, filter, sort and
 * pagination params applied. Each row carries its own mapped courses, so the
 * edit dialog needs no course join. Curriculum writes invalidate it through
 * `updateTag("courses")` in the courses revalidation helpers.
 */
async function fetchCurriculumCatalog(
  cookie: string,
  queryString: string,
): Promise<GetCurriculumCatalogResult> {
  "use cache";
  cacheTag("courses");

  try {
    const url = `${API_BASE_URL}/v1/curriculums${queryString ? `?${queryString}` : ""}`;
    const response = await fetch(url, { headers: { cookie } });

    if (!response.ok) {
      return {
        ok: false,
        error: `Failed to fetch curricula: ${response.statusText}`,
      };
    }

    const body = (await response.json()) as Omit<CurriculaPage, "curricula"> & {
      curricula: CurriculumRow[];
    };
    return {
      ok: true,
      data: {
        ...body,
        curricula: body.curricula.map(({ courses, ...curriculum }) => ({
          ...curriculum,
          entries: courses,
        })),
      },
    };
  } catch (err) {
    console.error(err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export const getCurriculumCatalog = cache(
  async (query: CurriculaQuery): Promise<GetCurriculumCatalogResult> => {
    // Redirects when there is no session.
    await requireUser();
    const cookie = (await headers()).get("cookie") ?? "";
    return fetchCurriculumCatalog(cookie, toQueryString(query));
  },
);
