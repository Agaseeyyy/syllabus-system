"use server";

import { submitCurriculum } from "@/modules/courses/lib/submit-curriculum";

export async function updateCurriculum(id: string, payload: unknown) {
  return submitCurriculum(
    "PUT",
    `/v1/curriculums/${encodeURIComponent(id)}`,
    payload,
    "Failed to update curriculum",
  );
}
