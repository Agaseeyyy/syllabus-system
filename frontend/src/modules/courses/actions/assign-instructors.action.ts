"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/config/constants";

export type AssignInstructorsResult =
  | { ok: true }
  | { ok: false; error: string };

export async function assignInstructorsAction(payload: {
  courseId: string;
  curriculumId: string;
  instructorIds: string[];
}): Promise<AssignInstructorsResult> {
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
        ok: false,
        error: `Failed to assign instructors: ${res.status} ${text}`,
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
