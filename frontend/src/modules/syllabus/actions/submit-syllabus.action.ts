"use server";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { AnnotationCoverage } from "@syllabus-system/shared";

import { postSyllabusTransition } from "@/modules/syllabus/lib/post-syllabus-transition";

/** Shape-check the submit response: the warning is advisory, never fatal. */
function readAnnotationCoverage(payload: unknown): AnnotationCoverage | undefined {
  const coverage = (payload as { annotationCoverage?: unknown } | null | undefined)?.annotationCoverage;
  if (!coverage || typeof coverage !== "object") return undefined;
  const record = coverage as AnnotationCoverage;
  return Array.isArray(record.keys) && Array.isArray(record.unmarked) ? record : undefined;
}

export async function submitSyllabus(
  id: string,
): Promise<{ ok: boolean; error?: string; annotationCoverage?: AnnotationCoverage }> {
  // Redirects when there is no session.
  await requireUser();

  const result = await postSyllabusTransition(id, "submit", {
    revalidatePaths: [
      `/program-chair/review-queue/${id}`,
      `/instructors/syllabi-list/${id}`,
    ],
    errorMessage: "Could not submit syllabus for review. Try again.",
    readPayload: true,
  });

  return {
    ok: result.ok,
    ...(result.error === undefined ? {} : { error: result.error }),
    annotationCoverage: readAnnotationCoverage(result.payload),
  };
}
