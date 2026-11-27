"use server";

import { submitProgramPlan } from "@/modules/courses/lib/submit-program-plan";

export async function updateProgramPlan(id: string, payload: unknown) {
  return submitProgramPlan(
    "PUT",
    `/v1/program-plans/${encodeURIComponent(id)}`,
    payload,
    "Failed to update program plan",
  );
}
