"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";
import { courseSchema } from "@/modules/courses/lib/schemas";

export async function saveCourse(args: {
  mode: "create" | "edit";
  courseId?: string;
  payload: unknown;
}) {
  await requireUser();

  const parsed = courseSchema.safeParse(args.payload);
  if (!parsed.success) {
    return {
      success: false,
      errors: parsed.error.issues
        .map((issue) => issue.message)
        .join("; "),
    };
  }
  const payload = parsed.data;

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
    revalidatePath("/admin/courses");
    return { success: true };
  } catch (err) {
    return {
      success: false,
      errors: err instanceof Error ? err.message : "Network error",
    };
  }
}
