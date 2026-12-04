"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { mutateResult } from "@/shared/lib/mutate-result";
import { revalidateProgramPlans } from "@/modules/courses/lib/revalidate-program-plans";
import type { RpaSyncReport } from "@/modules/courses/types/rpa-sync";
import type { RpaSyncResult } from "@/modules/courses/actions/run-rpa-sync.action";

/**
 * Apply a previously previewed SIAS sync using its short-lived token.
 */
export async function applyRpaSyncAction(input: {
  token: string;
}): Promise<RpaSyncResult> {
  const result = await mutateResult<{ report?: RpaSyncReport }>(
    `${API_BASE_URL}/v1/sias/sync-apply`,
    {
      method: "POST",
      body: input,
      resource: "apply the SIAS sync",
    },
  );
  if (!result.ok) return result;
  if (!result.json.report) {
    return { ok: false, error: "The server did not return a sync report." };
  }
  // Revalidate cached course and program-plan reads only after a successful apply.
  revalidateProgramPlans();
  return { ok: true, report: result.json.report };
}
