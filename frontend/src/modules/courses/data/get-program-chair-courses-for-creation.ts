import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { Course } from "@/shared/types/wizard";
import { API_BASE_URL } from "@/shared/lib/api";
import { canCreateSyllabusForPlacement } from "@/modules/courses/utils/academic-term";

type ApiCourse = {
  id: string;
  courseCode: string;
  title: string;
  units: number;
  classes: { type: string }[];
  curriculum?: {
    curriculumId: string;
    semester?: string | null;
    instructors?: { id: string }[];
  }[];
};

export type GetProgramChairCoursesForCreationResult =
  | { ok: true; data: Course[] }
  | { ok: false; error: string };

/**
 * Fetches the courses available to the signed-in instructor and maps them into
 * the `Course` shape consumed by the Create Syllabus wizard.
 *
 * @param activeSemester Semester from system settings. Null leaves every
 *   placement listed, because the draft semester cannot be compared.
 */
export const getProgramChairCoursesForCreation = cache(
  async (
    activeSemester: string | null = null,
  ): Promise<GetProgramChairCoursesForCreationResult> => {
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
      const courses: Course[] = list.flatMap((course) => {
        const placements = (course.curriculum ?? []).filter((entry) =>
          canCreateSyllabusForPlacement(entry.semester, activeSemester),
        );
        // Prefer the PC's assigned placement. Fall back to the first placement.
        const curriculumId =
          placements.find((entry) =>
            entry.instructors?.some((i) => i.id === user.user.id),
          )?.curriculumId ??
          placements[0]?.curriculumId ??
          null;

        if (course.curriculum && course.curriculum.length > 0 && !curriculumId) {
          return [];
        }

        return [
          {
            id: course.id,
            title: course.title,
            code: course.courseCode,
            units: course.units + " units",
            curriculumId,
            classes: course.classes
              .map((classItem) =>
                classItem.type.toLowerCase().replace(/^./, (m) => m.toUpperCase()),
              )
              .join("/"),
          },
        ];
      });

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
