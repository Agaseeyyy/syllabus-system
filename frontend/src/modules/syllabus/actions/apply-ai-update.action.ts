"use server";

import { revalidatePath, updateTag } from "next/cache";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import { readApiError } from "@/modules/syllabus/utils/api-error";
import type { SyllabusContents } from "@/modules/syllabus/types/syllabus";
import type { AiUpdateReceipt } from "@/modules/syllabus/types/ai";
import type { AiUpdateProposal, AiFieldDecision } from "@/modules/syllabus/types/ai";
import type { DocumentOperationDecision } from "@syllabus-system/shared";

export type ApplyAiUpdateProposalParams = {
  syllabusId: string;
  proposalId: string;
  groupIds?: string[];
  rejectedGroupIds?: string[];
  fieldDecisions?: AiFieldDecision[];
  operationDecisions?: DocumentOperationDecision[];
};

export type ApplyAiUpdateProposalResult =
  | {
      ok: true;
      syllabusId: string;
      updatedAt: string;
      standardsRevision?: string;
      contents: SyllabusContents;
      suggestion?: Partial<SyllabusContents>;
      diffSummary?: Record<string, unknown>;
      receipt?: AiUpdateReceipt;
      proposal?: AiUpdateProposal;
      fieldReviewStaged?: boolean;
    }
  | {
      ok: false;
      error: string;
      isConflict?: boolean;
      isExpired?: boolean;
      isLocked?: boolean;
    };

export async function applyAiUpdateProposal({
  syllabusId,
  proposalId,
  groupIds,
  rejectedGroupIds,
  fieldDecisions,
  operationDecisions,
}: ApplyAiUpdateProposalParams): Promise<ApplyAiUpdateProposalResult> {
  await requireUser();
  try {
    const res = await fetch(
      `${API_BASE_URL}/v1/syllabus/${encodeURIComponent(syllabusId)}/ai-updates/${encodeURIComponent(proposalId)}/apply`,
      {
        method: "POST",
        headers: await authHeaders(),
        body: JSON.stringify({ groupIds, rejectedGroupIds, fieldDecisions, operationDecisions }),
      },
    );

    if (!res.ok) {
      const isConflict = res.status === 409;
      const isExpired = res.status === 410;
      const isLocked = res.status === 423;
      const error = await readApiError(res);
      return { ok: false, error, isConflict, isExpired, isLocked };
    }

    const data = await res.json().catch(() => ({}));
    updateTag("syllabus");
    revalidatePath(`/instructors/syllabi-list/${syllabusId}`);
    return {
      ok: true,
      syllabusId: (data.syllabusId as string | undefined) ?? syllabusId,
      updatedAt: (data.updatedAt as string | undefined) ?? new Date().toISOString(),
      standardsRevision: data.standardsRevision as string | undefined,
      contents: (data.contents as SyllabusContents | undefined) ?? {},
      suggestion: data.suggestion as Partial<SyllabusContents> | undefined,
      diffSummary: data.diffSummary as Record<string, unknown> | undefined,
      receipt: data.receipt as AiUpdateReceipt | undefined,
      proposal: data.proposal as AiUpdateProposal | undefined,
      fieldReviewStaged: data.fieldReviewStaged === true,
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Failed to apply AI proposal. Try again.",
    };
  }
}
