"use server";

import { ROLES } from "@/shared/constants/roles";
import { requireUser } from "@/shared/lib/auth/require-user";
import {
  patchUser,
  type UserMutationResult,
} from "@/modules/admin/lib/patch-user";

export type UpdateUserSiasCodeResult = UserMutationResult;

// The SIAS faculty code lets the term-load sync match a SIAS row to this
// account. An empty string clears the mapping.
export async function updateUserSiasCode(
  userId: string,
  code: string,
): Promise<UpdateUserSiasCodeResult> {
  const user = await requireUser([ROLES.ADMIN]);
  if (user.user.role !== "ADMIN") {
    return {
      ok: false,
      error: "Only administrators can change SIAS instructor codes.",
    };
  }

  return patchUser(
    userId,
    "sias-code",
    { code },
    "Could not update SIAS code",
  );
}
