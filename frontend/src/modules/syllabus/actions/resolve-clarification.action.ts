"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import { readApiError } from "@/modules/syllabus/utils/api-error";
import type { ClarificationOption } from "@syllabus-system/shared";
import type { SelectedBookOverrideTarget } from "@/modules/syllabus/types/ai";

/**
 * Persist the instructor's answer to a partial-fulfillment question (handoff
 * §39, §49). The answer is an acknowledgement, not a new request: "exclude"
 * leaves the book out, "move_to_additional" and "include_anyway" start a fresh
 * guarded generation in the caller. Persisting the answer stops the card
 * reappearing after a reload, and keeps the override trace on the proposal.
 * §151 — a target names one week row and its exact book set; other targets on
 * the same consolidated question stay answerable.
 */
export async function resolveClarification({
  syllabusId,
  proposalId,
  option,
  target,
}: {
  syllabusId: string;
  proposalId: string;
  option: ClarificationOption;
  target?: SelectedBookOverrideTarget;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireUser();
  try {
    const res = await fetch(
      `${API_BASE_URL}/v1/syllabus/${encodeURIComponent(syllabusId)}/ai-updates/${encodeURIComponent(proposalId)}/clarification`,
      {
        method: "PATCH",
        headers: await authHeaders(),
        body: JSON.stringify({ option, ...(target ? { target } : {}) }),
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
