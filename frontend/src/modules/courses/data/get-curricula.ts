import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import type { CurriculumOption } from "@/modules/courses/types/curriculum";

export type GetCurriculaResult =
  | { ok: true; data: CurriculumOption[] }
  | { ok: false; error: string };

/**
 * Fetches all available curricula.
 */
export const getCurricula = cache(
  async (): Promise<GetCurriculaResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const cookieHeader = (await headers()).get("cookie") ?? "";
      const res = await fetch(`${API_BASE_URL}/v1/curriculums`, {
        headers: { cookie: cookieHeader },
        cache: "no-store",
      });

      if (!res.ok) {
        return {
          ok: false,
          error: `Failed to fetch curricula: ${res.statusText}`,
        };
      }

      const curricula = (await res.json()) as CurriculumOption[];
      return { ok: true, data: curricula };
    } catch (err) {
      console.error(err);
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  },
);
