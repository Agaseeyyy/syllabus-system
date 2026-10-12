import "server-only";

import { cache } from "react";

import { requireUser } from "@/shared/lib/auth/require-user";
import type { Course } from "@/shared/types/wizard";
import { API_BASE_URL } from "@/shared/lib/api";
import { fetchResult } from "@/shared/lib/fetch-result";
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
  }[];
};

export type GetAssignedCoursesForCreationResult =
  | { ok: true; data: Course[] }
  | { ok: false; error: string };

/**
 * Fetches the courses the signed-in user is assigned to teach and maps them into
 * the `Course` shape consumed by the Create Syllabus wizard. Role-agnostic: a
 * Program Chair listing here is assigned to that placement like any instructor.
 *
 * `/v1/courses/instructor` restricts both the courses and the placements it
 * returns to ones naming the caller, so every placement listed here is a seat
 * the caller teaches. What is left to decide is the term.
 *
 * @param activeSemester Semester from system settings. Null leaves every
 *   placement listed, because the draft semester cannot be compared.
 */
export const getAssignedCoursesForCreation = cache(
  async (
    activeSemester: string | null = null,
  ): Promise<GetAssignedCoursesForCreationResult> => {
    // Redirects when there is no session.
    await requireUser();

    const result = await fetchResult<{ courses: ApiCourse[] }>(
      `${API_BASE_URL}/v1/courses/instructor`,
      "assigned courses",
    );
    if (!result.ok) return result;

    const courses: Course[] = result.data.courses.flatMap((course) => {
      // Every placement here names the caller; a course can still be seated in
      // several curricula, and only this term's seats are open for a new draft.
      const placements = (course.curriculum ?? []).filter((entry) =>
        canCreateSyllabusForPlacement(entry.semester, activeSemester),
      );
      if (placements.length === 0) return [];

      return [
        {
          id: course.id,
          title: course.title,
          code: course.courseCode,
          units: course.units + " units",
          curriculumId: placements[0].curriculumId,
          curriculumIds: placements.map((placement) => placement.curriculumId),
          curriculumSemesterById: Object.fromEntries(
            placements.map((placement) => [placement.curriculumId, placement.semester ?? null]),
          ),
          classes: course.classes
            .map((classItem) =>
              classItem.type.toLowerCase().replace(/^./, (m) => m.toUpperCase()),
            )
            .join("/"),
        },
      ];
    });

    return { ok: true, data: courses };
  },
);
