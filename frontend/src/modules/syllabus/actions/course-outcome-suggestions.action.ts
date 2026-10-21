"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import type { SyllabusContents } from "../types/syllabus";

export async function requestCourseOutcomeSuggestions(id: string, contents: SyllabusContents) {
  await requireUser();
  try {
    const response = await fetch(
      `${API_BASE_URL}/v1/syllabus/${encodeURIComponent(id)}/course-outcome-suggestions`,
      { method: "POST", headers: await authHeaders(), body: JSON.stringify({ contents }) },
    );
    const data = await response.json();
    if (!response.ok) {
      return {
        ok: false as const,
        error: data.message ?? "Could not suggest course outcomes. Retry the request.",
      };
    }
    return {
      ok: true as const,
      suggestions: data.suggestions as { id: string; reason: string }[],
    };
  } catch {
    return {
      ok: false as const,
      error: "Could not reach SAM. Retry the course outcome request.",
    };
  }
}
