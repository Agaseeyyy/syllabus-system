"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

// PC/STAFF may only assign faculty roles. ADMIN is assignable exclusively
// through the admin module action, never from the faculty management table.
const facultyRoleSchema = z.enum([ROLES.INSTRUCTOR, ROLES.STAFF, ROLES.PC]);

export async function updateUserRole(
  userId: string,
  role: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  // Outside the try below: requireUser redirects by throwing, and the catch
  // would swallow that as an error message instead of navigating.
  await requireUser([ROLES.PC, ROLES.STAFF]);

  const parsed = facultyRoleSchema.safeParse(role);
  if (!parsed.success) {
    return { ok: false, error: "Invalid role." };
  }

  try {
    const res = await fetch(
      `${API_BASE_URL}/v1/users/${encodeURIComponent(userId)}/role`,
      {
        method: "PATCH",
        headers: await authHeaders(),
        body: JSON.stringify({ role: parsed.data }),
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

    updateTag("users");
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
