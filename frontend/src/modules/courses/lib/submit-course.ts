import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/api";
import { revalidateCourses } from "@/modules/courses/lib/revalidate-courses";

/**
 * Shared submit envelope for the course mutation actions: POST/PATCH to the
 * given path with the cookie header, revalidate the course listings on
 * success. Callers must run `requireUser()` themselves before invoking.
 */
export async function submitCourse(
  method: "POST" | "PATCH",
  path: string,
  body: unknown,
  failureMessage: string,
) {
  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text();
      return {
        success: false,
        errors: `${failureMessage}: ${res.status} ${text}`,
      };
    }

    revalidateCourses();
    return { success: true };
  } catch (err) {
    return {
      success: false,
      errors: err instanceof Error ? err.message : "Network error",
    };
  }
}
