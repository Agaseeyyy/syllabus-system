"use server";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";
import type { SyllabusContents } from "../types/syllabus";

export type AnnotateDraftResult =
  | {
      ok: true;
      contents: SyllabusContents;
      applied: { sdg: number; gad: number; ai: number };
      issues: string[];
      /** ANNOTATION_AI_ENABLED is off: nothing was marked, nothing to report. */
      disabled: boolean;
      /** The server already wrote the mapped contents under a version guard. */
      persisted: boolean;
      updatedAt: string | null;
    }
  | { ok: false; error: string };

/**
 * Explicit author action: ask SAM to mark SDG/GAD/AI spans on the CURRENT draft.
 * All-or-nothing: a failure returns the original contents untouched.
 */
export async function annotateDraft(id: string, contents: SyllabusContents): Promise<AnnotateDraftResult> {
  await requireUser();
  try {
    const response = await fetch(`${API_BASE_URL}/v1/syllabus/${encodeURIComponent(id)}/annotations`, {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({ contents }),
    });
    const result = await response.json();
    if (!response.ok) {
      return { ok: false as const, error: result.message ?? "Could not annotate the draft. Try again." };
    }
    return {
      ok: true as const,
      contents: result.contents as SyllabusContents,
      applied: result.applied as { sdg: number; gad: number; ai: number },
      issues: (result.issues ?? []) as string[],
      disabled: result.disabled === true,
      persisted: result.persisted === true,
      updatedAt: (result.updatedAt as string | null) ?? null,
    };
  } catch {
    return { ok: false as const, error: "Could not reach SAM to annotate the draft. The original content is unchanged." };
  }
}
