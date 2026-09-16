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

export type GetInstructorCoursesForCreationResult =
  | { ok: true; data: Course[] }
  | { ok: false; error: string };

/**
 * Fetches the courses available to the signed-in instructor and maps them into
 * the `Course` shape consumed by the Create Syllabus wizard.
 */
export const getInstructorCoursesForCreation = cache(
  async (): Promise<GetInstructorCoursesForCreationResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const res = await fetch(`${API_BASE_URL}/v1/courses/instructor`, {
        headers: { Cookie: (await headers()).get("cookie") ?? "" },
        cache: "no-store",
      });

      if (!res.ok) {
        return {
          ok: false,
          error: `Failed to fetch instructor courses: ${res.statusText}`,
        };
      }

      const json = (await res.json()) as { courses: ApiCourse[] };
      const courses: Course[] = json.courses.map((course) => ({
        id: course.id,
        title: course.title,
        code: course.courseCode,
        units: course.units + " units",
        // Scope to a placement the instructor is actually assigned to;
        // a course can exist in several curricula with different staff.
        curriculumId:
          course.curriculum?.find((entry) =>
            entry.instructors?.some((i) => i.id === user.user.id),
          )?.curriculumId ?? null,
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
