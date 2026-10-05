"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";
import { revalidateCurricula } from "@/modules/courses/lib/revalidate-curricula";

export async function approveCurriculum(payload: { curriculumId: string }) {
  // ADMIN also passes requireUser's allowed-roles check, matching the backend
  // route where ADMIN bypasses requireRole(PC).
  await requireUser([ROLES.PC]);
  try {
    const res = await fetch(
      `${API_BASE_URL}/v1/curriculums/${payload.curriculumId}/approve`,
      { method: "POST", headers: await authHeaders() },
    );

    if (!res.ok) {
      const text = await res.text();
      return {
        success: false,
        errors: `Failed to approve curriculum: ${res.status} ${text}`,
      };
    }

    // A curriculum leaving PENDING changes both catalogues and the
    // instructor-visible placement lists.
    revalidateCurricula();
    return { success: true };
  } catch (err) {
    return {
      success: false,
      errors: err instanceof Error ? err.message : "Network error",
    };
  }
}
