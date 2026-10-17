"use server";

import { updateTag } from "next/cache";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";

import { readApiError } from "@/modules/syllabus/utils/api-error";

export type CreateRevisionDraftResult =
  | { ok: true; jobId: string; status: "pending" | "running" }
  | {
      ok: true;
      syllabusId: string | null;
      templateId?: string | null;
      selectedProgramOutcomes?: { id: string; text: string }[];
      programOutcomes?: { id: string; text: string }[];
      contents?: Record<string, unknown>;
    }
  | { ok: false; error: string };

/**
 * Create a new draft revised from an approved repository syllabus.
 * Submit or poll the repository revision job using short authenticated requests.
 */
export async function createRevisionDraft(input: {
  sourceRepositoryId: string;
  courseId?: string;
  curriculumId?: string;
  templateId?: string;
  instruction?: string;
  jobId?: string;
}): Promise<CreateRevisionDraftResult> {
  // Redirects when there is no session.
  await requireUser();

  const body: Record<string, unknown> = {
    sourceRepositoryId: input.sourceRepositoryId,
    isRevision: true,
  };
  if (input.courseId) body.courseId = input.courseId;
  if (input.curriculumId) body.curriculumId = input.curriculumId;
  if (input.templateId) body.templateId = input.templateId;
  if (input.instruction) body.instruction = input.instruction;

  try {
    const res = await fetch(
      `${API_BASE_URL}/v1/syllabus/draft/repository-jobs${input.jobId ? `/${encodeURIComponent(input.jobId)}` : ""}`,
      {
        method: input.jobId ? "GET" : "POST",
        headers: await authHeaders(),
        ...(input.jobId ? {} : { body: JSON.stringify(body) }),
        cache: "no-store",
      },
    );

    if (!res.ok) {
      return { ok: false, error: await readApiError(res) };
    }

    const data = await res.json().catch(() => ({}));
    if (data.status === "pending" || data.status === "running") return { ok: true, jobId: data.jobId, status: data.status };
    if (data.status === "failed") return { ok: false, error: data.error || "Repository revision creation failed. Please retry." };
    const row = (data?.resources ?? data?.syllabus ?? data) as Record<string, unknown> | undefined;
    const syllabusId: string | null = (row?.id as string) ?? null;
    const templateId = (row?.templateId as string) ?? null;
    const selectedProgramOutcomes = (row?.selectedProgramOutcomes ?? null) as
      | { id: string; text: string }[]
      | null;
    const contents = (row?.contents ?? null) as Record<string, unknown> | null;

    // The source syllabus may be built on an inactive template revision, so
    // the template's POs are fetched directly rather than read from the
    // active-only template list the caller holds.
    let programOutcomes: { id: string; text: string }[] | undefined;
    if (templateId) {
      try {
        const tRes = await fetch(`${API_BASE_URL}/v1/templates/${encodeURIComponent(templateId)}`, {
          headers: await authHeaders(),
        });
        if (tRes.ok) {
          const tData = (await tRes.json().catch(() => null)) as {
            programOutcomes?: { id: string; text: string }[];
          } | null;
          programOutcomes = tData?.programOutcomes;
        }
      } catch {
        // PO review is optional enrichment; a failed lookup just skips it.
      }
    }

    updateTag("syllabus");
    return {
      ok: true,
      syllabusId,
      templateId,
      selectedProgramOutcomes: selectedProgramOutcomes ?? undefined,
      programOutcomes,
      contents: contents ?? undefined,
    };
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
