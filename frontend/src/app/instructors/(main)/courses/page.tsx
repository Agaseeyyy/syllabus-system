import type { Metadata } from "next";

import AdminCoursesPage, {
  type CoursesSearchParams,
} from "@/modules/courses/components/admin-courses-page";
import { getAssignedCoursesForCreation } from "@/modules/courses/data/get-assigned-courses-for-creation";
import { normalizeSemesterValue } from "@/modules/courses/lib/schemas";
import type { CourseSyllabusActions } from "@/modules/courses/types/curriculum";
import { getSettings } from "@/modules/settings/data/get-settings";
import { getSyllabusList } from "@/modules/syllabus/data/get-syllabus-list";
import { requireUser } from "@/shared/lib/auth/require-user";
import { ROLES } from "@/shared/constants/roles";

export const metadata: Metadata = {
  title: "Courses | Instructor",
  description: "Manage courses and curricula",
};

export default async function InstructorCoursesPage({
  searchParams,
}: {
  searchParams: Promise<CoursesSearchParams>;
}) {
  // The shared page accepts any signed-in role and the proxy fails open on a
  // cold cookie cache, so this is the only gate that keeps dean staff out here.
  await requireUser([ROLES.INSTRUCTOR]);

  const [settingsResult, syllabiResult] = await Promise.all([
    getSettings(),
    getSyllabusList(true),
  ]);
  const syllabusActionsByCourseId: Record<string, CourseSyllabusActions> = {};

  if (
    settingsResult.ok &&
    settingsResult.data.academicYear &&
    settingsResult.data.semester &&
    syllabiResult.ok
  ) {
    const { academicYear, semester } = settingsResult.data;
    const activeSemester = normalizeSemesterValue(semester);
    const currentSyllabi = syllabiResult.data.filter(
      (syllabus) =>
        syllabus.academicYear === academicYear &&
        normalizeSemesterValue(syllabus.semester) === activeSemester,
    );

    for (const syllabus of currentSyllabi) {
      const actions = syllabusActionsByCourseId[syllabus.courses.id] ?? {};
      actions.viewHref ??= `/instructors/syllabi-list/${syllabus.id}`;
      syllabusActionsByCourseId[syllabus.courses.id] = actions;
    }

    const assignedCoursesResult =
      await getAssignedCoursesForCreation(semester);
    if (assignedCoursesResult.ok) {
      const existingSyllabusKeys = new Set(
        syllabiResult.data.flatMap((syllabus) =>
          syllabus.curriculum
            ? [
                JSON.stringify([
                  syllabus.courses.id,
                  syllabus.curriculum.id,
                  syllabus.academicYear,
                  normalizeSemesterValue(syllabus.semester),
                ]),
              ]
            : [],
        ),
      );

      for (const course of assignedCoursesResult.data) {
        const curriculumIds =
          course.curriculumIds ??
          (course.curriculumId ? [course.curriculumId] : []);
        const availableCurriculumIds = curriculumIds.filter((curriculumId) => {
          const placementSemester =
            course.curriculumSemesterById?.[curriculumId] ?? semester;
          return !existingSyllabusKeys.has(
            JSON.stringify([
              course.id,
              curriculumId,
              academicYear,
              normalizeSemesterValue(placementSemester),
            ]),
          );
        });

        if (availableCurriculumIds.length === 0) continue;

        const params = new URLSearchParams({ courseId: course.id });
        if (availableCurriculumIds.length === 1) {
          params.set("curriculumId", availableCurriculumIds[0]);
        }
        const actions = syllabusActionsByCourseId[course.id] ?? {};
        actions.createHref = `/instructors/syllabi-list/create-syllabus?${params}`;
        syllabusActionsByCourseId[course.id] = actions;
      }
    }
  }

  return (
    <AdminCoursesPage
      searchParams={searchParams}
      basePath="/instructors/courses"
      canManageCourses={false}
      // Teachers can narrow the catalog to the courses they hold, but they open
      // on the whole repository like every other role.
      showMineFilter
      syllabusActionsByCourseId={syllabusActionsByCourseId}
    />
  );
}
