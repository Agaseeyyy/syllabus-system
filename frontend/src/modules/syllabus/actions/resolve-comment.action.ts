"use server";

import { requireUser } from "@/shared/lib/auth/require-user";

import { postSyllabusTransition } from "@/modules/syllabus/lib/post-syllabus-transition";

export async function resolveComment(
  id: string,
  activityLogId: string,
): Promise<{ ok: boolean; error?: string }> {
  // Redirects when there is no session.
  await requireUser();

  return postSyllabusTransition(id, "resolve-revisions", {
    body: { activityLogId },
    revalidatePaths: [
      `/instructors/syllabi-list/${id}`,
      `/program-chair/review-queue/${id}`,
    ],
    errorMessage: "Could not resolve comment. Try again.",
  });
}
