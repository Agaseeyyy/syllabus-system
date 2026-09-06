"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/api";

import type { SyllabusContents } from "@/modules/syllabus/types/syllabus";
import { requireUser } from "@/shared/lib/auth/require-user";

export async function updateSyllabus(
  id: string,
  contents: SyllabusContents,
): Promise<{
ok: boolean; error?: string }> {
  await requireUser();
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
    const res = await fetch(`${API_BASE_URL}/v1/syllabus/${id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify({ fieldKey, value }),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => res.statusText);
      let m = txt;
      try {
        const json = JSON.parse(txt);
        m = json.error || json.message || txt;
      } catch {}
      return { ok: false, error: m };
    }

    return { ok: true };
  } catch (error) {
    console.error(error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not save field. Try again.",
    };
  }
}
