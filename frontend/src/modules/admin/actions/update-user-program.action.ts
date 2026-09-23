"use server";

import { revalidatePath } from "next/cache";
import { ROLES } from "@/shared/constants/roles";
import { headers } from "next/headers";
import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";

export type UpdateUserProgramResult = { ok: true } | { ok: false; error: string };

// `programId` sets the reviewer's one program (null clears it). The FK lives on
// the user row, so a shared program is never displaced by another reviewer.
export async function updateUserProgram(
  userId: string,
  programId: string | null,
): Promise<UpdateUserProgramResult> {
  const user = await requireUser([ROLES.ADMIN]);
  if (user.user.role !== "ADMIN") {
    return {
      ok: false,
      error: "Only administrators can change user program assignments.",
    };
  }

  try {
    const res = await fetch(`${API_BASE_URL}/v1/users/${userId}/program`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify({ programId }),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return {
        ok: false,
        error: data.message || data.error || `Could not update program (${res.status}). Try again.`,
      };
    }

    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    // Reordering by "needs assignment" means a cleared or added program can
    // move this user to another page of the table.
    revalidatePath("/admin/users");
  }
}
