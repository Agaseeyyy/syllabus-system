import "server-only";

import { cache } from "react";
import { cacheTag } from "next/cache";
import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { RepositoryFacets } from "@/modules/repository/types/repository";
import { API_BASE_URL } from "@/shared/lib/api";

export type GetRepositoryFacetsResult =
  | { ok: true; data: RepositoryFacets }
  | { ok: false; error: string };

/**
 * Facet lists (years/programs/instructors) for the repository filters. Cached
 * per session cookie; invalidated by `updateTag("repository")` on writes.
 */
async function fetchRepositoryFacets(
  cookie: string,
): Promise<GetRepositoryFacetsResult> {
  "use cache";
  cacheTag("repository");

  try {
    const response = await fetch(`${API_BASE_URL}/v1/repository/facets`, {
      headers: { cookie },
    });

    if (!response.ok) {
      return {
        ok: false,
        error: `Failed to fetch repository facets: ${response.statusText}`,
      };
    }

    const data = (await response.json()) as RepositoryFacets;
    return {
      ok: true,
      data: {
        academicYears: data.academicYears ?? ["All Years"],
        programs: data.programs ?? ["All Programs"],
        instructors: data.instructors ?? ["All Instructors"],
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

export const getRepositoryFacets = cache(async (): Promise<GetRepositoryFacetsResult> => {
  // Redirects when there is no session.
  await requireUser();
  const cookie = (await headers()).get("cookie") ?? "";
  return fetchRepositoryFacets(cookie);
});
