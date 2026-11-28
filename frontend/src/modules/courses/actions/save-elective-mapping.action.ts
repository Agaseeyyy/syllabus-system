"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { ROLES } from "@/shared/constants/roles";
import { requireUser } from "@/shared/lib/auth/require-user";
import { revalidateProgramPlans } from "@/modules/courses/lib/revalidate-program-plans";

type Result = { success: true } | { success: false; error: string };

/**
 * Save or clear one elective slot for the program's active term. The next sync
 * rewrites the SIAS row, so the current plan still shows the slot until then.
 */
export async function saveElectiveMapping(
  programId: string,
  siasCode: string,
  courseId: string | null,
): Promise<Result> {
  await requireUser([ROLES.PC]);

  try {
    const response = await fetch(
      `${API_BASE_URL}/v1/program-plans/${encodeURIComponent(programId)}/electives`,
      {
        method: "PUT",
        headers: await authHeaders(),
        body: JSON.stringify({ siasCode, courseId }),
      },
    );

    if (!response.ok) {
      const text = await response.text();
      return {
        success: false,
        error: `Failed to save the elective mapping: ${response.status} ${text}`.trim(),
      };
    }

    revalidateProgramPlans();
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}
