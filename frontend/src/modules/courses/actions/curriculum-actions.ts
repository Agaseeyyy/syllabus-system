"use server";

import { revalidatePath } from "next/cache";

import { API_BASE_URL } from "@/shared/config/constants";
import { headers } from "next/headers";

export type CurriculumCourseEntryInput = {
  courseId: string;
  yearLevel: number[];
  semester: string;
  courseDescription?: string | null;
  prerequisites?: string | null;
};

export type CurriculumActionResult =
  | { ok: true }
  | { ok: false; error: string };

export async function createCurriculumAction(payload: {
  name: string;
  programId: string;
  courses?: CurriculumCourseEntryInput[];
}): Promise<CurriculumActionResult> {
  try {
    const res = await fetch(`${API_BASE_URL}/v1/curriculums`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? ''
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const text = await res.text();
      return {
        ok: false,
        error: `Failed to create curriculum: ${res.status} ${text}`,
      };
    }
    revalidatePath("/dean-staff/courses");
    revalidatePath("/program-chair/courses");
    revalidatePath("/dean-staff/curricula");
    revalidatePath("/program-chair/curricula");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}
