"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import { readApiError } from "@/modules/syllabus/utils/api-error";
import type { AiUpdateProposal } from "@/modules/syllabus/types/ai";

/**
 * Server action: list this draft's PROPOSED AI proposals, latest first.
 * Powers review recovery after a reload, when the in-flight generation job
 * (and its session-state review) is already gone.
 */
export async function fetchPendingProposals(
  syllabusId: string,
): Promise<{ ok: true; proposals: AiUpdateProposal[] } | { ok: false; error: string }> {
  await requireUser();
  try {
    const res = await fetch(
      `${API_BASE_URL}/v1/syllabus/${encodeURIComponent(syllabusId)}/ai-updates/pending`,
      { headers: await authHeaders() },
    );
    if (!res.ok) {
      const error = await readApiError(res);
      return { ok: false, error };
    }
    const body = await res.json();
    return { ok: true, proposals: body.proposals ?? [] };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Unable to load pending AI suggestions",
    };
  }
}
