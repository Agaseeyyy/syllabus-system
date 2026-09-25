import "server-only";

import { cache } from "react";
import { cacheTag } from "next/cache";
import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { Repository } from "@/modules/repository/types/repository";
import { API_BASE_URL } from "@/shared/lib/api";
import type { ApiResult } from "@/shared/lib/fetch-result";

export type GetRepositoryResult = ApiResult<Repository>;

/**
 * Fetches a single repository entry (with its document buffer) by id. Used by
 * the repository detail header. Archived entries are immutable until deleted,
 * so this is cached per (cookie, id) and dropped by `updateTag("repository")`.
 */
async function fetchRepository(
  cookie: string,
  id: string,
): Promise<GetRepositoryResult> {
  "use cache";
  cacheTag("repository");

  try {
    const res = await fetch(`${API_BASE_URL}/v1/repository/${id}`, {
      headers: { cookie },
    });
    if (!res.ok) {
      return { ok: false, error: `Failed to fetch repository: ${res.statusText}` };
    }
    return { ok: true, data: (await res.json()) as Repository };
  } catch (err) {
    console.error(err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export const getRepository = cache(async (id: string): Promise<GetRepositoryResult> => {
  // Redirects when there is no session.
  await requireUser();
  const cookie = (await headers()).get("cookie") ?? "";
  return fetchRepository(cookie, id);
});
