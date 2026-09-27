"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

// Program codes are the seed's short identifiers ("BSIT"), so a plain bounded
// string is enough; `null` clears the assignment.
const programIdSchema = z.string().min(1).max(64).nullable();

export async function updateUserProgram(
  userId: string,
  programId: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  // Outside the try below: requireUser redirects by throwing, and the catch
  // would swallow that as an error message instead of navigating.
  await requireUser([ROLES.STAFF]);

  const parsed = programIdSchema.safeParse(programId);
  if (!parsed.success) {
    return { ok: false, error: "Invalid program." };
  }

  try {
    const res = await fetch(
      `${API_BASE_URL}/v1/users/${encodeURIComponent(userId)}/program`,
      {
        method: "PATCH",
        headers: await authHeaders(),
        body: JSON.stringify({ programId: parsed.data }),
      },
    );

    if (!res.ok) {
      let message = "";
      try {
        const data = (await res.json()) as { message?: string; error?: string };
        message = data.message ?? data.error ?? "";
      } catch {
        message = await res.text();
      }
      return { ok: false, error: message || `API Error: ${res.statusText}` };
    }

    revalidatePath("/admin/users");
    revalidatePath("/program-chair/faculty");
    revalidatePath("/dean-staff/faculty");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}
