import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { requireUser } from "@/modules/auth/data/require-user";
import type {
  InstructorCourse,
  ProgramOption,
} from "@/modules/courses/types";
import { API_BASE_URL } from "@/shared/config/constants";

type ApiCourseCurriculum = {
  id: string;
  curriculumId: string;
  courseId: string;
  yearLevel: number[];
  semester: string;
  courseDescription: string | null;
  curriculum: { id: string; name: string };
  instructors: { id: string; name: string; email: string }[];
};

type ApiCourse = {
  id: string;
  courseCode: string;
  title: string;
  units: number;
  prerequisites?: string | null;
  courseDescription?: string | null;
  classes?: { type: string; hours: number }[];
  programs?: { id: string; name: string }[];
  curriculum?: ApiCourseCurriculum[];
};

export type GetInstructorCoursesResult =
  | {
      ok: true;
      data: { courses: InstructorCourse[]; programs: ProgramOption[] };
    }
  | { ok: false; error: string };

/**
 * Fetches the courses owned by the signed-in instructor along with the program
 * catalogue. Uses request-scoped caching and never throws to the caller.
 */
export const getInstructorCourses = cache(
  async (): Promise<GetInstructorCoursesResult> => {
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
          error: `Failed to fetch courses: ${res.statusText}`,
        };
      }

      const json = (await res.json()) as {
        courses: ApiCourse[];
        programs: ProgramOption[];
      };

      const courses: InstructorCourse[] = json.courses.map((c) => ({
        id: c.id,
        courseCode: c.courseCode,
        title: c.title,
        units: c.units,
        prerequisites: c.prerequisites ?? null,
        courseDescription: c.courseDescription ?? null,
        classes: c.classes ?? [],
        programs: c.programs ?? [],
        curriculum: c.curriculum ?? [],
      }));

      return { ok: true, data: { courses, programs: json.programs } };
    } catch (err) {
      console.error(err);
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Network error",
      };
    }
  },
);
