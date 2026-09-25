import "server-only";

import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type {
  InstructorCourse,
  InstructorCourseCurriculum,
} from "@/modules/courses/types";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult } from "@/shared/lib/fetch-result";
import { ROLES } from "@/shared/constants/roles";

type ApiCourse = {
  id: string;
  courseCode: string;
  title: string;
  units: number;
  classes?: { type: string; hours: number }[];
  curriculum?: InstructorCourseCurriculum[];
};

export type GetInstructorCoursesResult =
  | { ok: true; data: { courses: InstructorCourse[] } }
  | { ok: false; error: string };

/**
 * Fetches the courses owned by the signed-in instructor. Uses request-scoped
 * caching and never throws to the caller.
 */
export const getInstructorCourses = cache(
  async (): Promise<GetInstructorCoursesResult> => {
    // Reached only from /instructors/courses, and the backend's
    // GET /v1/courses/instructor carries no requireRole, so this is the sole
    // role gate for a cold-cache navigation that the proxy had to defer.
    await requireUser([ROLES.INSTRUCTOR]);

    const result = await fetchResult<{ courses: ApiCourse[] }>(
      `${API_BASE_URL}/v1/courses/instructor`,
      "courses",
    );
    if (!result.ok) return result;

    const courses: InstructorCourse[] = result.data.courses.map((c) => ({
      id: c.id,
      courseCode: c.courseCode,
      title: c.title,
      units: c.units,
      classes: c.classes ?? [],
      curriculum: c.curriculum ?? [],
    }));

    return { ok: true, data: { courses } };
  },
);
