import "server-only";

import { cache } from "react";
import { cacheTag } from "next/cache";
import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { type ApiResult } from "@/shared/lib/fetch-result";
import type { ProgramPlanOption } from "@/modules/courses/types/program-plan";

export type GetProgramPlansResult = ApiResult<ProgramPlanOption[]>;

/**
 * Fetches all available program plans.
 *
 * Cached per session cookie (`"use cache"` scopes cannot read `headers()`, so
 * the cookie is passed in as part of the cache key); course and plan
 * writes invalidate it via `updateTag("courses")` in the courses revalidation
 * helpers.
 */
async function fetchProgramPlans(cookie: string): Promise<GetProgramPlansResult> {
  "use cache";
  cacheTag("courses");

  try {
    const response = await fetch(`${API_BASE_URL}/v1/program-plans`, {
      headers: { cookie },
    });

    if (!response.ok) {
      return {
        ok: false,
        error: `Failed to fetch program plans: ${response.statusText}`,
      };
    }

    return { ok: true, data: (await response.json()) as ProgramPlanOption[] };
  } catch (err) {
    console.error(err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export const getProgramPlans = cache(async (): Promise<GetProgramPlansResult> => {
  // Redirects when there is no session.
  await requireUser();
  const cookie = (await headers()).get("cookie") ?? "";
  return fetchProgramPlans(cookie);
});
