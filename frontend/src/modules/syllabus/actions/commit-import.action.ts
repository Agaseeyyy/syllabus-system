"use server";

import { updateTag } from "next/cache";

import { ROLES } from "@/shared/constants/roles";
import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";
import { requireUser } from "@/shared/lib/auth/require-user";

// Commit the staged import against an existing course and curriculum placement.
export async function commitImportCourseSelectionAction(input: {
  templateId: string;
  contents: Record<string, unknown>;
  courseId: string;
  curriculumId: string;
}): Promise<
  | { success: true; data: { id: string; selectedProgramOutcomes?: { id: string; text: string }[] } }
  | { success: false; error: string }
> {
  // Redirects when the caller is signed out or lacks a role the backend gate
  // (INSTRUCTOR, PC, STAFF) allows; ADMIN passes via requireUser's bypass.
  await requireUser([ROLES.INSTRUCTOR, ROLES.PC, ROLES.STAFF]);

  // Untrusted POST boundary: mirror the client-side guard so whitespace-only
  // or missing required fields never reach the backend.
  const courseId = input.courseId?.trim() ?? "";
  const curriculumId = input.curriculumId?.trim() ?? "";
  const templateId = input.templateId?.trim() ?? "";
  if (!courseId || !curriculumId || !templateId) {
    return { success: false, error: "Select an assigned course to continue." };
  }

  try {
    const response = await fetch(`${API_BASE_URL}/v1/syllabus/import/commit`, {
      method: "POST",
      headers: await authHeaders(),
      body: JSON.stringify({
        templateId,
        contents: input.contents,
        courseId, curriculumId,
      }),
    });

    if (!response.ok) {
      const txt = await response.text().catch(() => response.statusText);
      let msg = txt;
      try {
        const json = JSON.parse(txt);
        msg = json.error || json.message || txt;
      } catch {}
      return {
        success: false,
        error: msg || "Could not import the syllabus. Try again.",
      };
    }

    const data = await response.json().catch(() => ({}));
    const row = (data?.resources ?? data) as Record<string, unknown>;
    const id = (row?.id as string) || "";
    const selectedProgramOutcomes = (row?.selectedProgramOutcomes ?? null) as
      | { id: string; text: string }[]
      | null;
    updateTag("syllabus");
    return {
      success: true,
      data: { id, selectedProgramOutcomes: selectedProgramOutcomes ?? undefined },
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      error: message || "Network error during import. Check your connection and try again.",
    };
  }
}
