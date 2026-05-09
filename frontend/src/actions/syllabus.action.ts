"use server";

import type {
  SyllabusContents,
  SyllabusDraft,
} from "@/app/instructors/syllabi-list/[id]/types";
import { API_BASE_URL } from "@/lib/contants";
import { normalizeDraftContents } from "@/utils/syllabus.utils";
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
      contents: normalizeDraftContents({
        contents: json.contents ?? {},
        structure,
      }),
      template: {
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
      template: {
        structure: { variables: [], loops: [] },
      },
    };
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
