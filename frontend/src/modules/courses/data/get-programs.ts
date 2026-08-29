import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { ProgramOption } from "@/modules/courses/types";
import { API_BASE_URL } from "@/shared/lib/api";

export type GetProgramsResult =
  | { ok: true; data: ProgramOption[] }
  | { ok: false; error: string };

export const getPrograms = cache(
  async (): Promise<GetProgramsResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const res = await fetch(`${API_BASE_URL}/v1/curriculums/programs`, {
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        cache: "no-store",
      });

      if (!res.ok) {
        return {
          ok: false,
          error: `Failed to fetch programs: ${res.statusText}`,
        };
      }

      const programs = (await res.json()) as ProgramOption[];
      return { ok: true, data: programs };
    } catch (err) {
      console.error(err);
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  },
);
