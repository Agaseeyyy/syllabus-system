"use server";

import { ROLES } from "@/shared/constants/roles";

import { requireUser } from "@/shared/lib/auth/require-user";
import { postSyllabusTransition } from "@/modules/syllabus/server-lib";

export async function approveSyllabus(
  id: string,
  note?: string,
): Promise<{ ok: boolean; error?: string }> {
  // Redirects when there is no session.
  await requireUser([ROLES.PC]);

  return postSyllabusTransition(id, "approve", {
    body: { note },
    revalidatePaths: [
      `/program-chair/review-queue/${id}`,
      `/program-chair/syllabi-list/${id}`,
    ],
    errorMessage: "Could not approve syllabus. Try again.",
  });
}
