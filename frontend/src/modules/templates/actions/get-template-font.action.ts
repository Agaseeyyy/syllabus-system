"use server";

import { requireUser } from "@/shared/lib/auth/require-user";
import { fetchTemplateResource } from "@/modules/templates/utils/fetch-template-resource";

export type GetTemplateFontResult =
  | { success: true; fontFamily: string | null }
  | { success: false; error?: string };

export async function getTemplateFontAction(
  templateId: string,
): Promise<GetTemplateFontResult> {
  await requireUser();
  if (!templateId) {
    return { success: false, error: "Template ID is required" };
  }

  const result = await fetchTemplateResource(templateId, "font");
  if (!result.ok) {
    return { success: false, error: result.error };
  }

  return {
    success: true,
    fontFamily: (result.data.fontFamily as string | null) ?? null,
  };
}
