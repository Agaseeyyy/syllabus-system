"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/config/constants";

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
      error: error instanceof Error ? error.message : "Unable to save syllabus",
    };
  }
}
