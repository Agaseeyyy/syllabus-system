"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { mutateResult } from "@/shared/lib/mutate-result";
import { revalidateProgramPlans } from "@/modules/courses/lib/revalidate-program-plans";
import type { RpaSyncReport } from "@/modules/courses/types/rpa-sync";

export type RpaSyncResult =
  | { ok: true; report: RpaSyncReport }
  | { ok: false; error: string };

/**
 * Run the all-CCS RPA sync. The backend owns the role check: Program Chairs can
 * run the normal sync, while the per-run overwrite is administrator-only.
 * Kept for compatibility; the UI now uses preview/apply.
 */
export async function runRpaSyncAction(input: {
  overwriteManualCourses: boolean;
  period?: string;
}): Promise<RpaSyncResult> {
  const result = await mutateResult<{ report?: RpaSyncReport }>(
    `${API_BASE_URL}/v1/sias/sync-now`,
    {
      method: "POST",
      body: input,
      resource: "run SIAS sync",
    },
  );
  if (!result.ok) return result;
  if (!result.json.report) {
    return { ok: false, error: "The server did not return a sync report." };
  }
  // The sync rewrites courses, placements and rosters. Bust the cached course
  // and program-plan reads so the page reflects the new plan immediately.
  revalidateProgramPlans();
  return { ok: true, report: result.json.report };
}
