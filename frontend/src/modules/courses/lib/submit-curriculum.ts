import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/api";
import { ROLES } from "@/shared/constants/roles";
import { requireUser } from "@/shared/lib/auth/require-user";
import { curriculumSchema } from "@/modules/courses/lib/schemas";
import { revalidateCurricula } from "@/modules/courses/lib/revalidate-curricula";

/**
 * Shared submit envelope for the curriculum create/update actions: validate,
 * PUT/POST to the curriculums endpoint, revalidate on success.
 */
export async function submitCurriculum(
  method: "POST" | "PUT",
  path: string,
  payload: unknown,
  failureMessage: string,
) {
  await requireUser([ROLES.STAFF, ROLES.PC]);

  const parsed = curriculumSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      success: false,
      errors: parsed.error.issues
        .map((issue) => issue.message)
        .join("; "),
    };
  }
  const body = JSON.stringify(parsed.data);

  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body,
    });

    if (!res.ok) {
      const text = await res.text();
      return {
        success: false,
        errors: `${failureMessage}: ${res.status} ${text}`,
      };
    }

    revalidateCurricula();
    return { success: true };
  } catch (err) {
    return {
      success: false,
      errors: err instanceof Error ? err.message : "Network error",
    };
  }
}
