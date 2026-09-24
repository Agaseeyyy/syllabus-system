"use server";

import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/api";
import { requireUser } from "@/shared/lib/auth/require-user";
import { curriculumSchema } from "@/modules/courses/lib/schemas";
import { revalidateCurricula } from "@/modules/courses/lib/revalidate-curricula";

export async function updateCurriculum(id: string, payload: unknown) {
  await requireUser();

  const parsed = curriculumSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      success: false,
      errors: parsed.error.issues
        .map((issue) => issue.message)
        .join("; "),
    };
  }
  const body = JSON.stringify(parsed.data);

  try {
    const res = await fetch(`${API_BASE_URL}/v1/curriculums/${id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body,
    });

    if (!res.ok) {
      const text = await res.text();
      return {
        success: false,
        errors: `Failed to update curriculum: ${res.status} ${text}`,
      };
    }

    revalidateCurricula();
    return { success: true };
  } catch (err) {
    return {
      success: false,
      errors: err instanceof Error ? err.message : "Network error",
    };
  }
}
