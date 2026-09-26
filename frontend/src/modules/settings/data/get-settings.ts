import "server-only";

import { cache } from "react";
import { cacheTag } from "next/cache";
import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/api";
import type { ApiResult } from "@/shared/lib/fetch-result";
import type { Settings } from "@/modules/settings/types/settings";

export type GetSettingsResult = ApiResult<Settings>;

/**
 * Tagged cache boundary for the institutional settings read. `"use cache"`
 * scopes cannot call `headers()`, so the session cookie is passed in as part
 * of the cache key (same pattern as the repository loaders); the unauth
 * redirect stays outside the cached scope in `getSettings`. The implicit
 * default lifetime fits: low-changelog admin config whose writes invalidate
 * the tag immediately anyway.
 */
async function fetchSettings(cookie: string): Promise<GetSettingsResult> {
  "use cache";
  cacheTag("settings");

  try {
    const response = await fetch(`${API_BASE_URL}/v1/settings`, {
      headers: { cookie },
    });

    if (!response.ok) {
      return {
        ok: false,
        error: `Failed to fetch settings: ${response.statusText}`,
      };
    }

    return { ok: true, data: (await response.json()) as Settings };
  } catch (err) {
    console.error(err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export const getSettings = cache(
  async (): Promise<GetSettingsResult> => {
    // Redirects when there is no session, so the result is always a user.
    await requireUser();
    const cookie = (await headers()).get("cookie") ?? "";
    return fetchSettings(cookie);
  },
);
