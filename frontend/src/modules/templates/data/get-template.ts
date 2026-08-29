import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { Template } from "@/modules/templates/types/template";
import { API_BASE_URL } from "@/shared/lib/api";

export type GetTemplateByIdResult =
  | { ok: true; data: { template: Template } }
  | { ok: false; error: string };

/**
 * Fetches a single template by id.
 */
export const getTemplateById = cache(
  async (id: string): Promise<GetTemplateByIdResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const response = await fetch(`${API_BASE_URL}/v1/templates/${id}`, {
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        cache: "no-store",
      });

      if (!response.ok) {
        return {
          ok: false,
          error: `Failed to fetch template: ${response.statusText}`,
        };
      }

      const data = (await response.json()) as Template;
      return { ok: true, data: { template: data } };
    } catch (err) {
      console.error(err);
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  },
);
