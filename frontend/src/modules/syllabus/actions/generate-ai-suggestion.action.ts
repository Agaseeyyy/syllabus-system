"use server";

import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/config/constants";

import { readApiError } from "@/modules/syllabus/utils/api-error";
import type { SyllabusAiSuggestion } from "@/modules/syllabus/types/ai";
import type {
  SyllabusContents,
  SyllabusDraft,
} from "@/modules/syllabus/types/syllabus";

export async function generateSyllabusAiSuggestion({
  syllabusId,
  mode,
  targetSection,
  currentContents,
  instruction,
  withBookLookup,
}: {
  syllabusId: string;
  mode: "full" | "section";
  targetSection?: string;
  currentContents: SyllabusContents;
  instruction?: string;
  withBookLookup?: boolean;
}): Promise<{ ok: true; data: SyllabusAiSuggestion } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/ai/generate-syllabus`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify({
        syllabusId,
        mode,
        targetSection,
        currentContents,
        instruction,
        withBookLookup,
      }),
    });

    if (!res.ok) {
      const error = await readApiError(res);
      return { ok: false, error };
    }

    return { ok: true, data: await res.json() };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : "Unable to generate syllabus",
    };
  }
}
