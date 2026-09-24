"use server";

import { ROLES } from "@/shared/constants/roles";
import { requireUser } from "@/shared/lib/auth/require-user";

import { postSyllabusTransition } from "@/modules/syllabus/lib/post-syllabus-transition";

import type { RevisionNote } from "@/shared/types/approval";

export async function requestRevision(
  id: string,
  notes: RevisionNote[],
): Promise<{ ok: boolean; error?: string }> {
  // Redirects when the caller is signed out or lacks the PC role.
  await requireUser([ROLES.PC]);

  return postSyllabusTransition(id, "request-revision", {
    body: { notes },
    revalidatePaths: [
      `/program-chair/review-queue/${id}`,
      `/instructors/syllabi-list/${id}`,
    ],
    errorMessage: "Could not request revision. Try again.",
  });
}
