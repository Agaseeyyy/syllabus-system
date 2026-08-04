import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import { API_BASE_URL } from "@/shared/lib/config/constants";
import type {
  AdminCourse,
  CurriculumOption,
} from "@/modules/courses/types/curriculum";

export type GetAdminCoursesResult =
  | {
      ok: true;
      data: {
        courses: AdminCourse[];
        curricula: CurriculumOption[];
      };
    }
  | { ok: false; error: string };

export const getAdminCourses = cache(
  async (): Promise<GetAdminCoursesResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const cookieHeader = (await headers()).get("cookie") ?? "";
      const baseHeaders: Record<string, string> = { cookie: cookieHeader };

      const [coursesRes, curriculaRes] = await Promise.all([
        fetch(`${API_BASE_URL}/v1/courses`, {
          headers: baseHeaders,
          cache: "no-store",
        }),
        fetch(`${API_BASE_URL}/v1/curriculums`, {
          headers: baseHeaders,
          cache: "no-store",
        }),
      ]);

      if (!coursesRes.ok) {
        return {
          ok: false,
          error: `Failed to fetch courses: ${coursesRes.statusText}`,
        };
      }
      const courses = (await coursesRes.json()) as AdminCourse[];
      const curricula: CurriculumOption[] = curriculaRes.ok
        ? ((await curriculaRes.json()) as CurriculumOption[])
        : [];

      return { ok: true, data: { courses, curricula } };
    } catch (err) {
      console.error(err);
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  },
);
