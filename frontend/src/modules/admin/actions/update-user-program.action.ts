"use server";

import { ROLES } from "@/shared/constants/roles";
import { requireUser } from "@/shared/lib/auth/require-user";
import {
  patchUser,
  type UserMutationResult,
} from "@/modules/admin/lib/patch-user";

export type UpdateUserProgramResult = UserMutationResult;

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

  return patchUser(
    userId,
    "program",
    { programId },
    "Could not update program",
  );
}
