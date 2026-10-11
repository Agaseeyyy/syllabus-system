"use server";

import { revalidatePath, updateTag } from "next/cache";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";

import type { SyllabusContents } from "@/modules/syllabus/types/syllabus";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ChoiceSelectionsSchema } from "@syllabus-system/shared";
import { z } from "zod";

async function patchSyllabus(id: string, body: Record<string, unknown>) {
  return fetch(`${API_BASE_URL}/v1/syllabus/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: await authHeaders(),
    body: JSON.stringify(body),
  });
}

export async function updateSyllabusSelections(id: string, contents: SyllabusContents, selectedProgramOutcomeIds: string[], choiceSelections: Record<string, string[]>, standardsRevision?: string) {
  await requireUser();
  const validated = z.object({ selectedProgramOutcomeIds: z.array(z.string().min(1)).max(100), choiceSelections: ChoiceSelectionsSchema }).safeParse({ selectedProgramOutcomeIds, choiceSelections });
  if (!validated.success) return { ok: false as const, error: "Check program outcomes and selection lists." };
  try {
    const response = await patchSyllabus(id, { contents, ...validated.data, ...(standardsRevision ? { standardsRevision } : {}) });
    const data = await response.json();
    if (!response.ok) return { ok: false as const, error: data.message ?? data.error ?? "Could not update syllabus selections." };
    updateTag("syllabus");
    return { ok: true as const };
  } catch {
    return { ok: false as const, error: "Could not save selections. Retry your changes." };
  }
}

export async function refreshSyllabusStandards() {
  await requireUser();
  updateTag("syllabus");
  updateTag("syllabus-standards");
}

export async function updateSyllabus(
  id: string,
  contents: SyllabusContents,
  standardsRevision?: string,
): Promise<{
ok: boolean; error?: string }> {
  await requireUser();
  try {
    const res = await patchSyllabus(id, { contents, ...(standardsRevision ? { standardsRevision } : {}) });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return { ok: false, error: data.message ?? data.error ?? `Could not save syllabus: ${res.statusText}` };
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
