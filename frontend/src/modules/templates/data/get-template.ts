import "server-only";

import { cache } from "react";
import { cacheLife, cacheTag } from "next/cache";
import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { Template } from "@/modules/templates/types/template";
import { API_BASE_URL } from "@/shared/lib/api";

type GetTemplateByIdResult =
  | { ok: true; data: { template: Template } }
  | { ok: false; error: string };

/**
 * Tagged cache boundary for a single template read. Cached per id and per
 * session cookie (see get-templates.ts for the pattern). All template writes
 * bust the coarse "templates" tag, so a mutation to one id invalidates every
 * cached template read; that over-invalidation is intentional.
 */
async function fetchTemplateById(
  cookie: string,
  id: string,
): Promise<GetTemplateByIdResult> {
  "use cache";
  cacheTag("templates");
  cacheLife("hours");

  try {
    const res = await fetch(`${API_BASE_URL}/v1/templates/${id}`, {
      headers: { cookie },
    });

    if (!res.ok) {
      return {
        ok: false,
        error: `Failed to fetch template: ${res.statusText}`,
      };
    }

    return {
      ok: true,
      data: { template: (await res.json()) as Template },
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
 * Fetches a single template by id.
 */
export const getTemplateById = cache(
  async (id: string): Promise<GetTemplateByIdResult> => {
    // Redirects when there is no session.
    await requireUser();
    const cookie = (await headers()).get("cookie") ?? "";
    return fetchTemplateById(cookie, id);
  },
);
