import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { Repository } from "@/modules/repository/types/repository";
import { API_BASE_URL } from "@/shared/lib/api";

export type GetRepositoryResult =
  | { ok: true; data: Repository }
  | { ok: false; error: string };

/**
 * Fetches a single repository entry (with its document buffer) by id. Used by
 * the repository detail header.
 */
export const getRepository = cache(
  async (id: string): Promise<GetRepositoryResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const response = await fetch(`${API_BASE_URL}/v1/repository/${id}`, {
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        cache: "no-store",
      });
      if (!response.ok) {
        return {
          ok: false,
          error: `Failed to fetch repository: ${response.statusText}`,
        };
      }

      const data = (await response.json()) as Repository;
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
