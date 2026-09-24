"use server";

import { submitCurriculum } from "@/modules/courses/lib/submit-curriculum";

export async function createCurriculum(payload: unknown) {
  return submitCurriculum(
    "POST",
    "/v1/curriculums",
    payload,
    "Failed to create curriculum",
  );
}
