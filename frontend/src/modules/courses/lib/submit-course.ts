import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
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
      headers: await authHeaders(),
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const body = await res.json().catch(() => null);
      const detail =
        body?.message || body?.error || `${res.status} ${res.statusText}`;
      return {
        success: false,
        errors: `${failureMessage}: ${detail}`,
      };
    }

    revalidateCourses();
    // A partial write reports which placements it left alone, so the caller can
    // say so instead of closing the form on a silent omission.
    const data = await res.json().catch(() => null);
    const resource = data?.resource ?? data?.resources ?? null;
    return {
      success: true,
      notices: Array.isArray(data?.notices) ? (data.notices as string[]) : [],
      // A create that found the exact course returns the existing row and
      // attaches it to the caller's program instead of duplicating it.
      attached: Boolean(data?.attached),
      protectedSyllabi: Array.isArray(data?.protectedSyllabi)
        ? data.protectedSyllabi
        : [],
      // Create answers with `resource`, update with `resources`; the form
      // needs the id to apply an elective mapping after the save.
      courseId: typeof resource?.id === "string" ? resource.id : null,
    };
  } catch (err) {
    return {
      success: false,
      errors: err instanceof Error ? err.message : "Network error",
    };
  }
}
