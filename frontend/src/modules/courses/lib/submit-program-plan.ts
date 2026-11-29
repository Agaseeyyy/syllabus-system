import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { ROLES } from "@/shared/constants/roles";
import { requireUser } from "@/shared/lib/auth/require-user";
import {
  programPlanSchema,
  serializeProgramPlanPayload,
} from "@/modules/courses/lib/schemas";
import { revalidateProgramPlans } from "@/modules/courses/lib/revalidate-program-plans";

/**
 * Shared submit envelope for the program-plan update action: validate,
 * PUT to the program-plans endpoint, revalidate on success.
 */
export async function submitProgramPlan(
  method: "POST" | "PUT",
  path: string,
  payload: unknown,
  failureMessage: string,
) {
  await requireUser([ROLES.STAFF, ROLES.PC]);

  const parsed = programPlanSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      success: false,
      errors: parsed.error.issues
        .map((issue) => issue.message)
        .join("; "),
    };
  }
  const body = JSON.stringify(serializeProgramPlanPayload(parsed.data));

  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: await authHeaders(),
      body,
    });

    if (!res.ok) {
      const text = await res.text();
      return {
        success: false,
        errors: `${failureMessage}: ${res.status} ${text}`,
      };
    }

    revalidateProgramPlans();
    return { success: true };
  } catch (err) {
    return {
      success: false,
      errors: err instanceof Error ? err.message : "Network error",
    };
  }
}
