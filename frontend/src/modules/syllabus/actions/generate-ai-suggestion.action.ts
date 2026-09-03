"use server";

import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/api";

import { readApiError } from "@/modules/syllabus/utils/api-error";
import type { GenerationProgress, SyllabusAiSuggestion } from "@/modules/syllabus/types/ai";
import { requireUser } from "@/shared/lib/auth/require-user";
import type {
  SyllabusContents,
} from "@/modules/syllabus/types/syllabus";

export type { GenerationProgress };

export type StartSyllabusGenerationParams = {
  syllabusId: string;
  mode: "full" | "section" | "segment";
  targetSection?: string;
  includeKeys?: string[];
  contextSections?: Record<string, unknown>;
  currentContents: SyllabusContents;
  instruction?: string;
  withBookLookup?: boolean;
};

export async function startSyllabusGeneration({
  syllabusId,
  mode,
  targetSection,
  includeKeys,
  contextSections,
  currentContents,
  instruction,
  withBookLookup,
}: StartSyllabusGenerationParams): Promise<{ ok: true; jobId: string } | { ok: false; error: string }> {
  await requireUser();
  try {
    const submit = await fetch(`${API_BASE_URL}/v1/ai/generate-syllabus`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify({
        syllabusId,
        mode,
        targetSection,
        includeKeys,
        contextSections,
        currentContents,
        instruction,
        withBookLookup,
      }),
    });

    if (!submit.ok) {
      const error = await readApiError(submit);
      return { ok: false, error };
    }

    const { jobId } = await submit.json();
    if (!jobId) {
      return { ok: false, error: "Generation job could not be started." };
    }
    return { ok: true, jobId };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "Unable to start generation",
    };
  }
}

export async function getSyllabusGenerationJob(
  jobId: string,
): Promise<
  | { ok: true; status: "pending" | "running"; progress: GenerationProgress | null }
  | { ok: true; status: "done"; result: SyllabusAiSuggestion }
  | { ok: false; error: string }
> {
  await requireUser();
  try {
    const cookie = (await headers()).get("cookie") ?? "";
    const poll = await fetch(
      `${API_BASE_URL}/v1/ai/generate-syllabus/${jobId}`,
      { headers: { Cookie: cookie } },
    );
    if (!poll.ok) {
      const error = await readApiError(poll);
      return { ok: false, error };
    }
    const body = await poll.json();
    if (body.status === "done") {
      return { ok: true, status: "done", result: body.result as SyllabusAiSuggestion };
    }
    if (body.status === "failed") {
      return { ok: false, error: body.error ?? "Generation failed." };
    }
    return { ok: true, status: body.status, progress: (body.progress as GenerationProgress | null) ?? null };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "Unable to check generation status",
    };
  }
}
