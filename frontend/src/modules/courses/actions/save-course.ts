"use server";

import { revalidatePath } from "next/cache";

import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/config/constants";

type CurriculumEntryInput = {
  curriculumId: string;
  yearLevel: number[];
  semester: string;
  courseDescription?: string | null;
  prerequisites?: string | null;
};

type CoursePayload = {
  courseCode: string;
  title: string;
  units: number;
  curriculumEntries: CurriculumEntryInput[];
};

export type SaveCourseResult = { ok: true } | { ok: false; error: string };

export async function saveCourse(args: {
  mode: "create" | "edit";
  courseId?: string;
  payload: CoursePayload;
}): Promise<SaveCourseResult> {
  const url =
    args.mode === "edit" && args.courseId
      ? `${API_BASE_URL}/v1/courses/${args.courseId}`
      : `${API_BASE_URL}/v1/courses`;
  const method = args.mode === "edit" ? "PATCH" : "POST";

  try {
    const res = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify(args.payload),
    });
    if (!res.ok) {
      const text = await res.text();
      return {
        ok: false,
        error: `Failed to save course: ${res.status} ${text}`,
      };
    }
    revalidatePath("/dean-staff/courses");
    revalidatePath("/program-chair/courses");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}
