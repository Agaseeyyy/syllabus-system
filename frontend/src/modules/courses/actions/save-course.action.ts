"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/config/constants";
import { requireUser } from "@/shared/lib/auth/require-user";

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

export async function saveCourse(args: {
  mode: "create" | "edit";
  courseId?: string;
  payload: CoursePayload;
}) {
  await requireUser();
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
        success: false,
        errors: `Failed to save course: ${res.status} ${text}`,
      };
    }
    revalidatePath("/instructors/courses");
    revalidatePath("/dean-staff/courses");
    revalidatePath("/program-chair/courses");
    return { success: true };
  } catch (err) {
    return {
      success: false,
      errors: err instanceof Error ? err.message : "Network error",
    };
  }
}
