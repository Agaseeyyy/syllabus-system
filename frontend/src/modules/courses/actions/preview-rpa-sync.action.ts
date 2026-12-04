"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { mutateResult } from "@/shared/lib/mutate-result";
import type { RpaSyncPreview } from "@/modules/courses/types/rpa-sync";

export type PreviewRpaSyncResult =
  | { ok: true; preview: RpaSyncPreview }
  | { ok: false; error: string };

/**
 * Fetch a dry-run SIAS sync preview and short-lived apply token.
 */
export async function previewRpaSyncAction(input: {
  overwriteManualCourses: boolean;
  period?: string;
}): Promise<PreviewRpaSyncResult> {
  const result = await mutateResult<{ preview?: RpaSyncPreview }>(
    `${API_BASE_URL}/v1/sias/sync-preview`,
    { method: "POST", body: input, resource: "preview the SIAS sync" },
  );
  if (!result.ok) return result;
  if (!result.json.preview) {
    return { ok: false, error: "The server did not return a sync preview." };
  }
  return { ok: true, preview: result.json.preview };
}
