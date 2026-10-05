"use server";

import { revalidatePath, updateTag } from "next/cache";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";

import type { SyllabusContents } from "@/modules/syllabus/types/syllabus";
import { requireUser } from "@/shared/lib/auth/require-user";

async function patchSyllabus(id: string, body: Record<string, unknown>) {
  return fetch(`${API_BASE_URL}/v1/syllabus/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: await authHeaders(),
    body: JSON.stringify(body),
  });
}

export async function updateSyllabus(
  id: string,
  contents: SyllabusContents,
): Promise<{
ok: boolean; error?: string }> {
  await requireUser();
  try {
    const res = await patchSyllabus(id, { contents });

    if (!res.ok) {
      return { ok: false, error: `API Error: ${res.statusText}` };
    }

    updateTag("syllabus");
    revalidatePath(`/instructors/syllabi-list/${id}`);
    return { ok: true };
  } catch (error) {
    console.error(error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not save syllabus. Try again.",
    };
  }
}

export async function updateSyllabusField(
  id: string,
  fieldKey: string,
  value: unknown,
): Promise<{ ok: boolean; error?: string }> {
  await requireUser();
  try {
    const res = await patchSyllabus(id, { fieldKey, value });

    if (!res.ok) {
      const txt = await res.text().catch(() => res.statusText);
      let m = txt;
      try {
        const json = JSON.parse(txt);
        m = json.error || json.message || txt;
      } catch {}
      return { ok: false, error: m };
    }

    updateTag("syllabus");
    return { ok: true };
  } catch (error) {
    console.error(error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not save field. Try again.",
    };
  }
}

// Post-import PO review: persists the instructor's program-outcome selection
// together with the draft contents so the backend re-prefills the contents PO
// section from the incoming selection (see updateDraft).
export async function updateSyllabusProgramOutcomes(
  id: string,
  contents: Record<string, unknown>,
  selectedProgramOutcomes: { id: string; text: string }[],
): Promise<{ ok: boolean; error?: string }> {
  await requireUser();
  try {
    const res = await patchSyllabus(id, { contents, selectedProgramOutcomes });

    if (!res.ok) {
      const txt = await res.text().catch(() => res.statusText);
      let msg = txt;
      try {
        const json = JSON.parse(txt);
        msg = json.error || json.message || txt;
      } catch {}
      return { ok: false, error: msg };
    }

    updateTag("syllabus");
    revalidatePath(`/instructors/syllabi-list/${id}`);
    return { ok: true };
  } catch (error) {
    console.error(error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not save program outcomes. Try again.",
    };
  }
}
