"use server";

import { requireUser } from "@/shared/lib/auth/require-user";

import { postSyllabusTransition } from "@/modules/syllabus/lib/post-syllabus-transition";

export async function submitSyllabus(id: string): Promise<{ ok: boolean; error?: string }> {
  // Redirects when there is no session.
  await requireUser();

  return postSyllabusTransition(id, "submit", {
    revalidatePaths: [
      `/program-chair/review-queue/${id}`,
      `/instructors/syllabi-list/${id}`,
    ],
    errorMessage: "Could not submit syllabus for review. Try again.",
  });
}
