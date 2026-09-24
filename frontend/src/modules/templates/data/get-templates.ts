import "server-only";

import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { Template } from "@/modules/templates/types/template";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult } from "@/shared/lib/fetch-result";

type GetTemplatesResult =
  | { ok: true; data: { templates: Template[] } }
  | { ok: false; error: string };

/**
 * Lists all templates available to the signed-in user.
 */
export const getTemplates = cache(async (): Promise<GetTemplatesResult> => {
  // Redirects when there is no session.
  await requireUser();

  const result = await fetchResult<Template[]>(`${API_BASE_URL}/v1/templates`, "templates");
  if (!result.ok) return result;
  return { ok: true, data: { templates: result.data } };
});
