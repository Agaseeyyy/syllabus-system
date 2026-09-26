import "server-only";

import { cache } from "react";
import { cacheLife, cacheTag } from "next/cache";
import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { Template } from "@/modules/templates/types/template";
import { API_BASE_URL } from "@/shared/lib/api";

type GetTemplatesResult =
  | { ok: true; data: { templates: Template[] } }
  | { ok: false; error: string };

/**
 * Tagged cache boundary for the template listing. `"use cache"` scopes cannot
 * call `headers()`, so the session cookie is passed in as part of the cache
 * key (same pattern as the settings/repository loaders); the unauth redirect
 * stays outside the cached scope in `getTemplates`. Template writes bust the
 * "templates" tag via `updateTag`/`revalidateTag` in the mutate actions.
 */
async function fetchTemplates(cookie: string): Promise<GetTemplatesResult> {
  "use cache";
  cacheTag("templates");
  cacheLife("hours");

  try {
    const res = await fetch(`${API_BASE_URL}/v1/templates`, {
      headers: { cookie },
    });

    if (!res.ok) {
      return {
        ok: false,
        error: `Failed to fetch templates: ${res.statusText}`,
      };
    }

    return {
      ok: true,
      data: { templates: (await res.json()) as Template[] },
    };
  } catch (err) {
    console.error(err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

/**
 * Lists all templates available to the signed-in user.
 */
export const getTemplates = cache(
  async (): Promise<GetTemplatesResult> => {
    // Redirects when there is no session.
    await requireUser();
    const cookie = (await headers()).get("cookie") ?? "";
    return fetchTemplates(cookie);
  },
);
