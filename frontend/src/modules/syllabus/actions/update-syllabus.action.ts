"use server";

import { revalidatePath, updateTag } from "next/cache";

import { API_BASE_URL } from "@/shared/lib/api";
import { authHeaders } from "@/shared/lib/auth-headers";

import type { SyllabusContents } from "@/modules/syllabus/types/syllabus";
import { requireUser } from "@/shared/lib/auth/require-user";
import { getSyllabus } from "../data/get-syllabus";
import { ChoiceSelectionsSchema, COURSE_SDG_SELECTION } from "@syllabus-system/shared";
import { z } from "zod";

async function patchSyllabus(id: string, body: Record<string, unknown>) {
  return fetch(`${API_BASE_URL}/v1/syllabus/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: await authHeaders(),
    body: JSON.stringify(body),
  });
}

export async function updateSyllabusSelections(id: string, contents: SyllabusContents, selectedProgramOutcomeIds: string[], choiceSelections: Record<string, string[]>, standardsRevision?: string, expectedUpdatedAt?: string, completeCreationReview = false) {
  await requireUser();
  const validated = z.object({ selectedProgramOutcomeIds: z.array(z.string().min(1)).max(100), choiceSelections: ChoiceSelectionsSchema }).safeParse({ selectedProgramOutcomeIds, choiceSelections });
  if (!validated.success) return { ok: false as const, error: "Check program outcomes and selection lists." };
  if (completeCreationReview && !validated.data.choiceSelections[COURSE_SDG_SELECTION]?.length) return { ok: false as const, error: "Select at least one course SDG to continue." };
  try {
    const response = await patchSyllabus(id, { contents, ...validated.data, ...(standardsRevision ? { standardsRevision } : {}), ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}) });
    const data = await response.json();
    if (!response.ok) return { ok: false as const, error: data.message ?? data.error ?? "Could not update syllabus selections." };
    updateTag("syllabus");
    const body = (data?.resources ?? data ?? {}) as {
      contents?: SyllabusContents;
      updatedAt?: string;
    };
    return {
      ok: true as const,
      contents: body.contents as SyllabusContents | undefined,
      updatedAt: body.updatedAt,
    };
  } catch {
    return { ok: false as const, error: "Could not save selections. Retry your changes." };
  }
}

/** Persisted contents for re-syncing the form after a refused explicit save. */
export async function getPersistedSyllabusContents(id: string) {
  await requireUser();
  try {
    const syllabus = await getSyllabus({ id });
    // A fallback draft (transient load failure) has no updatedAt; never
    // present it as the persisted row.
    if (!syllabus.updatedAt) return { ok: false as const };
    return { ok: true as const, contents: syllabus.contents, updatedAt: syllabus.updatedAt };
  } catch {
    return { ok: false as const };
  }
}

export async function refreshSyllabusStandards() {
  await requireUser();
  updateTag("syllabus");
  updateTag("syllabus-standards");
}

export type UpdateSyllabusOptions = {
  standardsRevision?: string;
  expectedUpdatedAt?: string;
  baseUpdatedAt?: string;
};

export type UpdateSyllabusResult = {
  ok: boolean;
  error?: string;
  isConflict?: boolean;
  status?: number;
  contents?: SyllabusContents;
  updatedAt?: string;
  standardsRevision?: string;
};

export async function updateSyllabus(
  id: string,
  contents: SyllabusContents,
  optionsOrRevision?: UpdateSyllabusOptions | string,
): Promise<UpdateSyllabusResult> {
  await requireUser();
  const standardsRevision =
    typeof optionsOrRevision === "string"
      ? optionsOrRevision
      : optionsOrRevision?.standardsRevision;
  const expectedUpdatedAt =
    typeof optionsOrRevision === "object"
      ? (optionsOrRevision.expectedUpdatedAt ?? optionsOrRevision.baseUpdatedAt)
      : undefined;

  try {
    const res = await patchSyllabus(id, {
      contents,
      ...(standardsRevision ? { standardsRevision } : {}),
      ...(expectedUpdatedAt ? { expectedUpdatedAt, baseUpdatedAt: expectedUpdatedAt } : {}),
    });

    if (!res.ok) {
      const isConflict = res.status === 409;
      const data = await res.json().catch(() => ({}));
      return {
        ok: false,
        isConflict,
        status: res.status,
        error:
          data.message ??
          data.error ??
          (isConflict
            ? "The draft was modified by another session. Refresh before saving."
            : `Could not save syllabus: ${res.statusText}`),
      };
    }

    const data = await res.json().catch(() => ({}));
    // updateDraft returns the saved record wrapped as { message, resources }.
    // Fall back to a flat body so the action keeps working if the save response
    // is normalized to the apply endpoint's canonical shape.
    const body = (data?.resources ?? data ?? {}) as {
      contents?: SyllabusContents;
      updatedAt?: string;
      standardsRevision?: string | null;
    };
    updateTag("syllabus");
    revalidatePath(`/instructors/syllabi-list/${id}`);
    return {
      ok: true,
      contents: body.contents ?? contents,
      updatedAt: body.updatedAt,
      standardsRevision: body.standardsRevision ?? standardsRevision,
    };
  } catch (error) {
    console.error(error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not save syllabus. Try again.",
    };
  }
}

export type UpdateSyllabusFieldResult = {
  ok: boolean;
  error?: string;
  isConflict?: boolean;
  status?: number;
  fieldKey?: string;
  // Canonical, server-normalized value for the saved field (from resources.value).
  value?: unknown;
  updatedAt?: string;
};

export async function updateSyllabusField(
  id: string,
  fieldKey: string,
  value: unknown,
  options?: UpdateSyllabusOptions,
): Promise<UpdateSyllabusFieldResult> {
  await requireUser();
  const expectedUpdatedAt =
    typeof options === "object"
      ? (options.expectedUpdatedAt ?? options.baseUpdatedAt)
      : undefined;
  const standardsRevision =
    typeof options === "object" ? options.standardsRevision : undefined;
  try {
    const res = await patchSyllabus(id, {
      fieldKey,
      value,
      ...(standardsRevision ? { standardsRevision } : {}),
      ...(expectedUpdatedAt ? { expectedUpdatedAt, baseUpdatedAt: expectedUpdatedAt } : {}),
    });

    if (!res.ok) {
      const isConflict = res.status === 409;
      const data = await res.json().catch(() => ({}));
      return {
        ok: false,
        isConflict,
        status: res.status,
        error:
          data.message ??
          data.error ??
          (isConflict
            ? "The draft was modified by another session. Refresh before saving."
            : `Could not save field: ${res.statusText}`),
      };
    }

    // Field route returns the canonical saved field wrapped as
    // { message, resources: { fieldKey, value, updatedAt } }.
    const data = await res.json().catch(() => ({}));
    const body = (data?.resources ?? data ?? {}) as {
      fieldKey?: string;
      value?: unknown;
      updatedAt?: string;
    };
    updateTag("syllabus");
    return {
      ok: true,
      fieldKey: body.fieldKey ?? fieldKey,
      value: body.value,
      updatedAt: body.updatedAt,
    };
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
  expectedUpdatedAt?: string,
  choiceSelections?: Record<string, string[]>,
): Promise<{ ok: boolean; error?: string }> {
  await requireUser();
  if (choiceSelections && !choiceSelections[COURSE_SDG_SELECTION]?.length) return { ok: false, error: "Select at least one course SDG to continue." };
  try {
    const choices = choiceSelections ? { choiceSelections: ChoiceSelectionsSchema.parse(choiceSelections) } : {};
    const res = await patchSyllabus(id, { contents, selectedProgramOutcomes, ...choices, ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}) });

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
