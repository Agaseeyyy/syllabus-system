import "server-only";

import { cache } from "react";
import { cacheTag } from "next/cache";
import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import { type ApiResult } from "@/shared/lib/fetch-result";
import type { CurriculumOption } from "@/modules/courses/types/curriculum";

export type GetCurriculaResult = ApiResult<CurriculumOption[]>;

/**
 * Fetches all available curricula.
 *
 * Cached per session cookie (`"use cache"` scopes cannot read `headers()`, so
 * the cookie is passed in as part of the cache key); course and curriculum
 * writes invalidate it via `updateTag("courses")` in the courses revalidation
 * helpers.
 */
async function fetchCurricula(cookie: string): Promise<GetCurriculaResult> {
  "use cache";
  cacheTag("courses");

  try {
    const response = await fetch(`${API_BASE_URL}/v1/curriculums`, {
      headers: { cookie },
    });

    if (!response.ok) {
      return {
        ok: false,
        error: `Failed to fetch curricula: ${response.statusText}`,
      };
    }

    return { ok: true, data: (await response.json()) as CurriculumOption[] };
  } catch (err) {
    console.error(err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export const getCurricula = cache(async (): Promise<GetCurriculaResult> => {
  // Redirects when there is no session.
  await requireUser();
  const cookie = (await headers()).get("cookie") ?? "";
  return fetchCurricula(cookie);
});
