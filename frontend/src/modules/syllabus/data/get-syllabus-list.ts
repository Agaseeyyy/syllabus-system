import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { InstructorSyllabus } from "@/modules/syllabus/types/instructor-syllabus";
import { API_BASE_URL } from "@/shared/lib/api";

export type GetSyllabusListResult =
  | { ok: true; data: InstructorSyllabus[] }
  | { ok: false; error: string };

/**
 * Lists the instructor's syllabi for the syllabi list page.
 */
export const getSyllabusList = cache(
  async (): Promise<GetSyllabusListResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const res = await fetch(`${API_BASE_URL}/v1/syllabus`, {
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        cache: "no-store",
      });
      if (!res.ok) {
        return {
          ok: false,
          error: `Failed to fetch syllabus list: ${res.statusText}`,
        };
      }
      const data = (await res.json()) as InstructorSyllabus[];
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
