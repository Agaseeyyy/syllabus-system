"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";

export async function assignInstructors(payload: {
  courseId: string;
  curriculumId: string;
  instructorIds: string[];
}) {
  await requireUser();
  try {
    const res = await fetch(
      `${API_BASE_URL}/v1/courses/${payload.courseId}/assign-instructors`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: (await headers()).get("cookie") ?? ''
        },
        body: JSON.stringify({
          curriculumId: payload.curriculumId,
          instructorIds: payload.instructorIds,
        }),
      },
    );

    if (!res.ok) {
      const text = await res.text();
      return {
        success: false,
        errors: `Failed to assign instructors: ${res.status} ${text}`,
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
