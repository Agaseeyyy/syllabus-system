"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import type { SyllabusContents } from "../types/syllabus";
import { z } from "zod";

export async function requestCreationSdgSuggestions(courseId: string, curriculumId: string, courseDescription: string) {
  await requireUser();
  const input = z.object({ courseId: z.string().min(1), curriculumId: z.string().min(1), courseDescription: z.string().max(20000) }).safeParse({ courseId, curriculumId, courseDescription });
  if (!input.success) return { ok: false as const, error: "Select a course and curriculum, and keep the description within 20,000 characters." };
  try {
    const response = await fetch(`${API_BASE_URL}/v1/syllabus/creation-sdg-suggestions`, {
      method: "POST", headers: await authHeaders(), body: JSON.stringify(input.data),
    });
    const data = await response.json();
    if (!response.ok) return { ok: false as const, error: data.message ?? "Could not suggest SDGs. Retry or select them manually." };
    return { ok: true as const, suggestions: data.suggestions as { id: string; reason: string }[] };
  } catch { return { ok: false as const, error: "Could not reach SAM. Retry or select SDGs manually." }; }
}

export async function requestSdgSuggestions(id: string, contents: SyllabusContents) {
  await requireUser();
  try {
    const response = await fetch(`${API_BASE_URL}/v1/syllabus/${encodeURIComponent(id)}/sdg-suggestions`, {
      method: "POST", headers: await authHeaders(), body: JSON.stringify({ contents }),
    });
    const data = await response.json();
    if (!response.ok) return { ok: false as const, error: data.message ?? "Could not suggest SDGs. Retry the request." };
    return { ok: true as const, suggestions: data.suggestions as { id: string; reason: string }[] };
  } catch { return { ok: false as const, error: "Could not reach SAM. Retry the SDG request." }; }
}
