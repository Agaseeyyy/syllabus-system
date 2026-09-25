"use server";

import { updateTag } from "next/cache";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";

import { readApiError } from "@/modules/syllabus/utils/api-error";

export type CreateRevisionDraftResult =
  | { ok: true; syllabusId: string | null }
  | { ok: false; error: string };

/**
 * Create a new draft revised from an approved repository syllabus.
 * Primary channel is POST /v1/syllabus/draft?sourceRepositoryId=; when that
 * route is not deployed (404) it falls back to POST /v1/syllabus/revise.
 */
export async function createRevisionDraft(input: {
  sourceRepositoryId: string;
  courseId?: string;
  curriculumId?: string;
  instruction?: string;
}): Promise<CreateRevisionDraftResult> {
  // Redirects when there is no session.
  await requireUser();

  const body: Record<string, unknown> = {
    sourceRepositoryId: input.sourceRepositoryId,
    isRevision: true,
  };
  if (input.courseId) body.courseId = input.courseId;
  if (input.curriculumId) body.curriculumId = input.curriculumId;
  if (input.instruction) body.instruction = input.instruction;

  try {
    let res = await fetch(
      `${API_BASE_URL}/v1/syllabus/draft?sourceRepositoryId=${encodeURIComponent(
        input.sourceRepositoryId,
      )}`,
      {
        method: "POST",
        headers: await authHeaders(),
        body: JSON.stringify(body),
      },
    );

    if (!res.ok && res.status === 404) {
      res = await fetch(`${API_BASE_URL}/v1/syllabus/revise`, {
        method: "POST",
        headers: await authHeaders(),
        body: JSON.stringify({ ...body, syllabusId: input.sourceRepositoryId }),
      });
    }

    if (!res.ok) {
      return { ok: false, error: await readApiError(res) };
    }

    const data = await res.json().catch(() => ({}));
    const syllabusId: string | null =
      data?.resources?.id ?? data?.id ?? data?.syllabus?.id ?? null;

    updateTag("syllabus");
    return { ok: true, syllabusId };
  } catch (error) {
    console.error(error);
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "Could not generate revision. Try again.",
    };
  }
}
