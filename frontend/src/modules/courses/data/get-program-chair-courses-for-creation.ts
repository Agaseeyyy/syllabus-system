import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { Course } from "@/shared/types/wizard";
import { API_BASE_URL } from "@/shared/lib/api";

type ApiCourse = {
  id: string;
  courseCode: string;
  title: string;
  units: number;
  classes: { type: string }[];
  curriculum?: {
    curriculumId: string;
    instructors?: { id: string }[];
  }[];
};

export type GetProgramChairCoursesForCreationResult =
  | { ok: true; data: Course[] }
  | { ok: false; error: string };

/**
 * Fetches the courses available to the signed-in instructor and maps them into
 * the `Course` shape consumed by the Create Syllabus wizard.
 */
export const getProgramChairCoursesForCreation = cache(
  async (): Promise<GetProgramChairCoursesForCreationResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const res = await fetch(`${API_BASE_URL}/v1/courses`, {
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        cache: "no-store",
      });

      if (!res.ok) {
        return {
          ok: false,
          error: `Failed to fetch courses: ${res.statusText}`,
        };
      }

      // Backend returns a bare array; tolerate wrapped shapes too.
      const json = (await res.json()) as ApiCourse[] | { courses: ApiCourse[] };
      const list: ApiCourse[] = Array.isArray(json) ? json : (json.courses ?? []);
      const courses: Course[] = list.map((course) => ({
        id: course.id,
        title: course.title,
        code: course.courseCode,
        units: course.units + " units",
        // Prefer a placement the PC is themselves assigned to; a course can
        // exist in several curricula with different staff. Fall back to the
        // first placement for courses the PC is not assigned to.
        curriculumId:
          course.curriculum?.find((entry) =>
            entry.instructors?.some((i) => i.id === user.user.id),
          )?.curriculumId ??
          course.curriculum?.[0]?.curriculumId ??
          null,
        classes: course.classes
          .map((classItem) =>
            classItem.type.toLowerCase().replace(/^./, (m) => m.toUpperCase()),
          )
          .join("/"),
      }));

      return { ok: true, data: courses };
    } catch (err) {
      console.error(err);
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  },
);
