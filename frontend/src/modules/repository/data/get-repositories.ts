import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { Repository } from "@/modules/repository/types/repository";
import { API_BASE_URL } from "@/shared/lib/api";

export type GetRepositoriesResult =
  | { ok: true; data: Repository[] }
  | { ok: false; error: string };

/**
 * Lists every archived syllabus in the repository. Used to power the
 * repository browser and the compare-candidate picker on the repository page.
 */
export const getRepositories = cache(
  async (): Promise<GetRepositoriesResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const response = await fetch(`${API_BASE_URL}/v1/repository`, {
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        cache: "no-store",
      });

      if (!response.ok) {
        return {
          ok: false,
          error: `Failed to fetch repository: ${response.statusText}`,
        };
      }

      const data = (await response.json()) as Repository[];
      return { ok: true, data };
    } catch (err) {
      console.error(err);
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  },
);
