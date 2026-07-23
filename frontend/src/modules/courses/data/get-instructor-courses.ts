import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/modules/auth/data/require-user";
import type { Course } from "@/modules/syllabus/types/wizard";
import { API_BASE_URL } from "@/shared/config/constants";

type ApiCourse = {
  id: string;
  courseCode: string;
  title: string;
  units: number;
  classes: { type: string }[];
  curriculum?: { curriculumId: string }[];
};

export type GetInstructorCoursesForCreationResult =
  | { ok: true; data: Course[] }
  | { ok: false; error: string };

/**
 * Fetches the courses available to the signed-in instructor and maps them into
 * the `Course` shape consumed by the Create Syllabus wizard.
 *
 * NOTE: Named `getInstructorCoursesForCreation` to avoid colliding with the
 * existing `getInstructorCourses` exported from `./get-courses`, which returns
 * the `{ courses, programs, error }` shape used by the Courses page.
 */
export const getInstructorCoursesForCreation = cache(
  async (): Promise<GetInstructorCoursesForCreationResult> => {
    const user = await requireUser();
    if (!user) return { ok: false, error: "Unauthorized" };

    try {
      const res = await fetch(`${API_BASE_URL}/v1/courses/instructor`, {
        headers: await headers(),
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
        curriculumId: course.curriculum?.[0]?.curriculumId ?? null,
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
