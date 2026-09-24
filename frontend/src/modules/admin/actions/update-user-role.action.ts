"use server";

import { ROLES } from "@/shared/constants/roles";
import { requireUser } from "@/shared/lib/auth/require-user";
import {
  patchUser,
  type UserMutationResult,
} from "@/modules/admin/lib/patch-user";

export type UpdateUserRoleResult = UserMutationResult;

export async function updateUserRole(
  userId: string,
  role: string,
): Promise<UpdateUserRoleResult> {
  const user = await requireUser([ROLES.ADMIN]);
  if (user.user.role !== "ADMIN") {
    return { ok: false, error: "Only administrators can change user roles." };
  }

  return patchUser(userId, "role", { role }, "Could not update role");
}
