"use server";

import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/api";

import { readApiError } from "@/modules/syllabus/utils/api-error";
import type { SyllabusAiSuggestion } from "@/modules/syllabus/types/ai";
import { requireUser } from "@/shared/lib/auth/require-user";
import type {
  SyllabusContents,
  SyllabusDraft,
} from "@/modules/syllabus/types/syllabus";

export async function generateSyllabusAiSuggestion({
  syllabusId,
  mode,
  targetSection,
  includeKeys,
  contextSections,
  currentContents,
  instruction,
  withBookLookup,
}: {
  syllabusId: string;
  mode: "full" | "section" | "segment";
  targetSection?: string;
  includeKeys?: string[];
  contextSections?: Record<string, unknown>;
  currentContents: SyllabusContents;
  instruction?: string;
  withBookLookup?: boolean;
}): Promise<{
ok: true; data: SyllabusAiSuggestion } | { ok: false; error: string }> {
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

    const cookie = (await headers()).get("cookie") ?? "";

    // Poll the job until it reaches a terminal state. The backend stays
    // non-blocking; we just wait for the background generation to finish.
    const deadline = Date.now() + 1000 * 60 * 4; // 4 min hard cap
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1500));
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
        return { ok: true, data: body.result };
      }
      if (body.status === "failed") {
        return { ok: false, error: body.error ?? "Generation failed." };
      }
    }

    return { ok: false, error: "Generation is taking too long. Please try again." };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "Unable to generate syllabus",
    };
  }
}
