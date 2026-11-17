"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import { readApiError } from "@/modules/syllabus/utils/api-error";
import type { ClarificationOption } from "@syllabus-system/shared";

/**
 * Persist the instructor's answer to a partial-fulfillment question (handoff
 * §39). Only "exclude" is durable here: the proposal already leaves the book
 * out, so the answer is acknowledgement, not a new request. It stops the card
 * reappearing after a reload. "move_to_additional" starts a fresh guarded
 * generation instead and never calls this action.
 */
export async function resolveClarification({
  syllabusId,
  proposalId,
  option,
}: {
  syllabusId: string;
  proposalId: string;
  option: ClarificationOption;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireUser();
  if (option !== "exclude") return { ok: true };
  try {
    const res = await fetch(
      `${API_BASE_URL}/v1/syllabus/${encodeURIComponent(syllabusId)}/ai-updates/${encodeURIComponent(proposalId)}/clarification`,
      {
        method: "PATCH",
        headers: await authHeaders(),
      },
    );
    if (!res.ok) return { ok: false, error: await readApiError(res) };
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Unable to save your answer",
    };
  }
}
