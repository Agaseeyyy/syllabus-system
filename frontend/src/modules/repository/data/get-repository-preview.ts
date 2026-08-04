import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { Repository } from "@/modules/repository/types/repository";
import { API_BASE_URL } from "@/shared/lib/config/constants";

export type GetRepositoryPreviewResult =
  | { ok: true; data: Repository }
  | { ok: false; error: string };

/**
 * Loads a repository entry's preview payload, including the document buffer
 * used by the repository detail viewer.
 */
export const getRepositoryPreview = cache(
  async (id: string): Promise<GetRepositoryPreviewResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const response = await fetch(
        `${API_BASE_URL}/v1/repository/${id}/preview`,
        {
          headers: await headers(),
          cache: "no-store",
        },
      );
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
