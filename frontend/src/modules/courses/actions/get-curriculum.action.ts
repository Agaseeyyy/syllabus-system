"use server";

import { headers } from "next/headers";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/config/constants";

export type CurriculumWithCourses = {
  id: string;
  name: string;
  programId: string;
  program?: { id: string; name: string };
  courses: {
    id: string;
    courseId: string;
    yearLevel: number[];
    semester: string;
    courseDescription?: string | null;
    prerequisites?: string | null;
  }[];
};

export async function getCurriculumById(
  id: string,
): Promise<
  | { ok: true; data: CurriculumWithCourses }
  | { ok: false; error: string }
> {
  const user = await requireUser();
  if (!user) return { ok: false, error: "Unauthorized" };

  try {
    const res = await fetch(`${API_BASE_URL}/v1/curriculums/${id}`, {
      headers: {
        Cookie: (await headers()).get("cookie") ?? "",
      },
      cache: "no-store",
    });

    if (!res.ok) {
      const text = await res.text();
      return {
        ok: false,
        error: `Failed to fetch curriculum: ${res.status} ${text}`,
      };
    }

    const data = (await res.json()) as CurriculumWithCourses;
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}
