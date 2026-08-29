import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { Template } from "@/modules/templates/types/template";
import { API_BASE_URL } from "@/shared/lib/api";

export type GetTemplatesResult =
  | { ok: true; data: { templates: Template[] } }
  | { ok: false; error: string };

/**
 * Lists all templates available to the signed-in user.
 */
export const getTemplates = cache(
  async (): Promise<GetTemplatesResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const res = await fetch(`${API_BASE_URL}/v1/templates`, {
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        cache: "no-store",
      });
      if (!res.ok) {
        return {
          ok: false,
          error: `Failed to fetch templates: ${res.statusText}`,
        };
      }
      const data = (await res.json()) as Template[];
      return { ok: true, data: { templates: data } };
    } catch (err) {
      console.error(err);
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  },
);
