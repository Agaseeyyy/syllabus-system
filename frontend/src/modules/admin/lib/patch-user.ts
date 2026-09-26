import { revalidatePath, updateTag } from "next/cache";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";

export type UserMutationResult = { ok: true } | { ok: false; error: string };

// Callers must run requireUser([ROLES.ADMIN]) and their role guard before
// invoking this, so authorization failures propagate instead of being
// wrapped in the result envelope.
export async function patchUser(
  userId: string,
  field: "role" | "program",
  body: Record<string, unknown>,
  failureMessage: string,
): Promise<UserMutationResult> {
  try {
    const res = await fetch(
      `${API_BASE_URL}/v1/users/${encodeURIComponent(userId)}/${encodeURIComponent(field)}`,
      {
        method: "PATCH",
        headers: await authHeaders(),
        body: JSON.stringify(body),
      },
    );

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return {
        ok: false,
        error:
          data.message ||
          data.error ||
          `${failureMessage} (${res.status}). Try again.`,
      };
    }

    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    updateTag("users");
    // The admin users table reorders and filters on role and program, so a
    // change can move this user to another page.
    revalidatePath("/admin/users");
  }
}
