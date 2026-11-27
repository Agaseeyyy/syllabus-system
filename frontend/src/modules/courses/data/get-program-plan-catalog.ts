import "server-only";

import { cache } from "react";
import { cacheTag } from "next/cache";
import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import type { ApiResult } from "@/shared/lib/fetch-result";
import type {
  ProgramCourseEditEntry,
  ProgramPlanEditTarget,
} from "@/modules/courses/types/program-plan";

/** One page of rows for both the table and the card grid. */
export const PROGRAM_PLANS_PAGE_SIZE = 9;

export type ProgramPlansQuery = {
  q?: string;
  programId?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
};

export type ProgramPlansPage = {
  programs: ProgramPlanEditTarget[];
  total: number;
  page: number;
  pageSize: number;
};

export type GetProgramPlanCatalogResult = ApiResult<ProgramPlansPage>;

/** The paginated endpoint returns placements under `programCourses`; the dialog reads `entries`. */
type ProgramPlanRow = Omit<ProgramPlanEditTarget, "entries"> & {
  programCourses: ProgramCourseEditEntry[];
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
}: ProgramPlansQuery): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (programId) params.set("programId", programId);
  if (sort) params.set("sort", sort);
  if (page) params.set("page", String(page));
  if (pageSize) params.set("pageSize", String(pageSize));
  return params.toString();
}

/**
 * Fetches one page of program plans with the server-side search, filter, sort and
 * pagination params applied. Each row carries its own mapped courses, so the
 * edit dialog needs no course join. Plan writes invalidate it through
 * `updateTag("courses")` in the courses revalidation helpers.
 */
async function fetchProgramPlanCatalog(
  cookie: string,
  queryString: string,
): Promise<GetProgramPlanCatalogResult> {
  "use cache";
  cacheTag("courses");

  try {
    const url = `${API_BASE_URL}/v1/program-plans${queryString ? `?${queryString}` : ""}`;
    const response = await fetch(url, { headers: { cookie } });

    if (!response.ok) {
      return {
        ok: false,
        error: `Failed to fetch program plans: ${response.statusText}`,
      };
    }

    const body = (await response.json()) as Omit<ProgramPlansPage, "programs"> & {
      programs: ProgramPlanRow[];
    };
    return {
      ok: true,
      data: {
        ...body,
        programs: body.programs.map(({ programCourses, ...program }) => ({
          ...program,
          entries: programCourses,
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

export const getProgramPlanCatalog = cache(
  async (query: ProgramPlansQuery): Promise<GetProgramPlanCatalogResult> => {
    // Redirects when there is no session.
    await requireUser();
    const cookie = (await headers()).get("cookie") ?? "";
    return fetchProgramPlanCatalog(cookie, toQueryString(query));
  },
);
