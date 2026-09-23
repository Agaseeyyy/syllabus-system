"use server";

import { revalidatePath } from "next/cache";
import { ROLES } from "@/shared/constants/roles";
import { headers } from "next/headers";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";

export type UpdateUserRoleResult =
  | { ok: true }
  | { ok: false; error: string };

export async function updateUserRole(userId: string, role: string): Promise<UpdateUserRoleResult> {
  const user = await requireUser([ROLES.ADMIN]);
  if (user.user.role !== "ADMIN") {
    return { ok: false, error: "Only administrators can change user roles." };
  }

  try {
    const res = await fetch(`${API_BASE_URL}/v1/users/${userId}/role`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify({ role }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return { ok: false, error: data.message || data.error || `Could not update role (${res.status}). Try again.` };
    }

    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  } finally {
    // The admin table sorts unassigned reviewers to the top and filters by
    // program, so a role change can move rows between pages.
    revalidatePath("/admin/users");
  }
}
