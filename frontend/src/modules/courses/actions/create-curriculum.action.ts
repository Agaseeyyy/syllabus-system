"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { API_BASE_URL } from "@/shared/lib/config/constants";
import { requireUser } from "@/shared/lib/auth/require-user";

export async function createCurriculum(payload: {
  name: string;
  programId: string;
  courses?: {
    courseId: string;
    yearLevel: number[];
    semester: string;
    courseDescription?: string | null;
    prerequisites?: string | null;
  }[];
}) {
  await requireUser();
  try {
    const res = await fetch(`${API_BASE_URL}/v1/curriculums`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: (await headers()).get("cookie") ?? "",
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const text = await res.text();
      return {
        success: false,
        errors: `Failed to create curriculum: ${res.status} ${text}`,
      };
    }

    revalidatePath("/dean-staff/courses");
    revalidatePath("/program-chair/courses");
    revalidatePath("/dean-staff/curricula");
    revalidatePath("/program-chair/curricula");
    return { success: true };
  } catch (err) {
    return {
      success: false,
      errors: err instanceof Error ? err.message : "Network error",
    };
  }
}
