import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { RepositoryFacets } from "@/modules/repository/types/repository";
import { API_BASE_URL } from "@/shared/lib/api";

export type GetRepositoryFacetsResult =
  | { ok: true; data: RepositoryFacets }
  | { ok: false; error: string };

export const getRepositoryFacets = cache(
  async (): Promise<GetRepositoryFacetsResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const response = await fetch(`${API_BASE_URL}/v1/repository/facets`, {
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        cache: "no-store",
        next: { tags: ["repository", "repository-facets"] },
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
  },
);
