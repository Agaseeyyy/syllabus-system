"use server";

import type {
  SyllabusAiSuggestion,
  SyllabusContents,
  SyllabusDraft,
} from "@/modules/syllabus/types";
import { API_BASE_URL } from "@/shared/config/constants";
import { normalizeDraftContents } from "@/shared/utils/syllabus.utils";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

export async function fetchSyllabi({
  id,
}: {
  id: string;
}): Promise<SyllabusDraft> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}`, {
      headers: await headers(),
    });
    if (!res.ok) {
      throw new Error(`API Error: ${res.statusText}`);
    }

    const json = await res.json();
    const structure = json.template?.structure ?? {};

    return {
      id: json.id,
      status: json.status,
      academicYear: json.academicYear,
      semester: json.semester,
      yearLevel: json.yearLevel,
      course: json.courses,
      selectedProgramOutcomes: json.selectedProgramOutcomes ?? [],
      contents: normalizeDraftContents({
        contents: json.contents ?? {},
        structure,
        course: json.courses,
        academicYear: json.academicYear,
        semester: json.semester,
        yearLevel: json.yearLevel,
      }),
      template: {
        id: json.template?.id ?? "",
        structure,
      },
    };
  } catch (error) {
    console.error(error);
    return {
      id,
      status: "DRAFT",
      academicYear: "",
      semester: "",
      yearLevel: 0,
      contents: {},
      course: { courseCode: "—", title: "Syllabus" },
      selectedProgramOutcomes: [],
      template: {
        id: "",
        structure: { variables: [], loops: [] },
      },
    };
  }
}

export async function generateSyllabusAiSuggestion({
  syllabusId,
  mode,
  targetSection,
  currentContents,
  instruction,
}: {
  syllabusId: string;
  mode: "full" | "section";
  targetSection?: string;
  currentContents: SyllabusContents;
  instruction?: string;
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

async function readApiError(res: Response) {
  try {
    const data = await res.json();
    return data.message ?? data.error ?? `API Error: ${res.statusText}`;
  } catch {
    return `API Error: ${res.statusText}`;
  }
}

export async function updateSyllabus(
  id: string,
  contents: SyllabusContents,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify({ contents }),
    });

    if (!res.ok) {
      return { ok: false, error: `API Error: ${res.statusText}` };
    }

    revalidatePath(`/instructors/syllabi-list/${id}`);
    return { ok: true };
  } catch (error) {
    console.error(error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Unable to save syllabus",
    };
  }
}

export async function deleteSyllabus(ids: string[]): Promise<void> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify(ids),
    });

    if (!res.ok) {
      throw new Error(`API Error: ${res.statusText}`);
    }
  } catch (error) {
    console.error(error);
  }

  revalidatePath("/instructors/syllabi-list");
}
