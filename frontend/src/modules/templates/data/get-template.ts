import "server-only";

import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { Template } from "@/modules/templates/types/template";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult } from "@/shared/lib/fetch-result";

type GetTemplateByIdResult =
  | { ok: true; data: { template: Template } }
  | { ok: false; error: string };

/**
 * Fetches a single template by id.
 */
export const getTemplateById = cache(
  async (id: string): Promise<GetTemplateByIdResult> => {
    // Redirects when there is no session.
    await requireUser();

    const result = await fetchResult<Template>(`${API_BASE_URL}/v1/templates/${id}`, "template");
    if (!result.ok) return result;
    return { ok: true, data: { template: result.data } };
  },
);
