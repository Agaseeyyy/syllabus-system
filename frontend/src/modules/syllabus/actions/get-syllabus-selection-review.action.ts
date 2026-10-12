"use server";

import { requireUser } from "@/shared/lib/auth/require-user";
import { getSyllabus } from "../data/get-syllabus";

export async function getSyllabusSelectionReview(id: string) {
  await requireUser();
  try {
    const syllabus = await getSyllabus({ id });
    return {
      ok: true as const,
      context: syllabus.standardsContext ?? null,
      selectedProgramOutcomeIds: syllabus.selectedProgramOutcomeIds ?? [],
      choiceSelections: syllabus.choiceSelections ?? {},
      contents: syllabus.contents,
    };
  } catch {
    return {
      ok: false as const,
      error:
        "Could not load the draft's program outcomes. Open the draft to review its selections.",
    };
  }
}
