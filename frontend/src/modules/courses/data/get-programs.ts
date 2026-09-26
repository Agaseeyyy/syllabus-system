import "server-only";

import { cache } from "react";
import { cacheTag } from "next/cache";
import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { ProgramOption } from "@/modules/courses/types";
import { API_BASE_URL } from "@/shared/lib/api";
import { type ApiResult } from "@/shared/lib/fetch-result";

export type GetProgramsResult = ApiResult<ProgramOption[]>;

/**
 * Fetches the program list, shared by the courses curriculum config and the
 * admin users page.
 *
 * Cached per session cookie (`"use cache"` scopes cannot read `headers()`, so
 * the cookie is passed in as part of the cache key).
 *
 * Relies on the implicit default lifetime. Safe here because programs are
 * seed-only reference data: the backend exposes GET and nothing else (no
 * POST/PUT/DELETE on `/programs`) and rows are written only by
 * `prisma/seed.js`, so the implicit 15m revalidate window bounds any reseed
 * lag (a reseed also always ships with the deploy that runs it, and the cache
 * namespace is deploy-scoped). Runtime course and curriculum writes still
 * bust the tag via `updateTag("courses")` in `revalidate-courses.ts` /
 * `revalidate-curricula.ts`.
 */
async function fetchPrograms(cookie: string): Promise<GetProgramsResult> {
  "use cache";
  cacheTag("courses");

  try {
    const response = await fetch(`${API_BASE_URL}/v1/curriculums/programs`, {
      headers: { cookie },
    });

    if (!response.ok) {
      return {
        ok: false,
        error: `Failed to fetch programs: ${response.statusText}`,
      };
    }

    return { ok: true, data: (await response.json()) as ProgramOption[] };
  } catch (err) {
    console.error(err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export const getPrograms = cache(async (): Promise<GetProgramsResult> => {
  // Redirects when there is no session.
  await requireUser();
  const cookie = (await headers()).get("cookie") ?? "";
  return fetchPrograms(cookie);
});
