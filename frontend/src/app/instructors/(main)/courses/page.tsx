import type { Metadata } from "next";

import { InstructorCourseFiltersBar } from "@/modules/courses/components/instructor-course-filters";
import { InstructorCoursesView } from "@/modules/courses/components/instructor-courses-view";
import { getInstructorCourses } from "@/modules/courses/data/get-instructor-courses";
import { getCurricula } from "@/modules/courses/data/get-curricula";
import { getInstructors } from "@/modules/courses/data/get-instructors";
import {
  ALL_FILTER_VALUE,
  collectCurriculumOptions,
  collectSemesterOptions,
  collectYearLevelOptions,
  filterInstructorCourses,
  getDefaultSemesterFilter,
  hasActiveFilters,
  parseInstructorCourseFilters,
  type InstructorCourseFilters,
  type InstructorCourseSearchParams,
} from "@/modules/courses/utils/instructor-course-filters";
import { getSettings } from "@/modules/settings/data/get-settings";
import { getSyllabusList } from "@/modules/syllabus/data/get-syllabus-list";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { getDynamicAcademicYear } from "@/shared/utils/utils";
import { AlertCircleIcon } from "lucide-react";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: "Courses",
  description: "View and manage your assigned courses",
};

export default async function InstructorCoursesPage({
  searchParams,
}: {
  searchParams: Promise<InstructorCourseSearchParams>;
}) {
  const params = await searchParams;

  const [coursesResult, syllabiResult, curriculaResult, instructorsResult, settingsResult] =
    await Promise.all([
      getInstructorCourses(),
      getSyllabusList(true),
      getCurricula(),
      getInstructors(),
      getSettings(),
    ]);

  const courses = coursesResult.ok ? coursesResult.data.courses : [];
  const syllabi = syllabiResult.ok ? syllabiResult.data : [];
  const curricula = curriculaResult.ok ? curriculaResult.data : [];
  const instructors = instructorsResult.ok ? instructorsResult.users : [];
  const loadError = coursesResult.ok ? null : coursesResult.error;

  const settings = settingsResult.ok ? settingsResult.data : null;
  // The settings row owns the active term. Fall back to the calendar only when no
  // academic year was ever configured, so a fresh install still lists its courses.
  const calendarYear = getDynamicAcademicYear().find((year) => year.current)?.full ?? "";
  const currentAcademicYear = settings?.academicYear || calendarYear;
  const currentSemester = settings?.academicYear ? settings.semester : null;

  const defaults: InstructorCourseFilters = {
    semester: getDefaultSemesterFilter(courses, currentSemester),
    curriculumId: ALL_FILTER_VALUE,
    yearLevel: ALL_FILTER_VALUE,
  };
  const filters = parseInstructorCourseFilters(params, defaults);

  return (
    <AppPageShell>
      <div className="flex flex-col gap-4">
        {loadError ? (
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertTitle>Unable to load courses</AlertTitle>
            <AlertDescription>{loadError}</AlertDescription>
          </Alert>
        ) : null}
        <InstructorCourseFiltersBar
          filters={filters}
          defaults={defaults}
          semesterOptions={collectSemesterOptions(courses)}
          curriculumOptions={collectCurriculumOptions(courses)}
          yearLevelOptions={collectYearLevelOptions(courses)}
        />
        <InstructorCoursesView
          courses={filterInstructorCourses(courses, filters)}
          syllabi={syllabi}
          curricula={curricula}
          instructors={instructors}
          currentAcademicYear={currentAcademicYear}
          currentSemester={currentSemester}
          filtersActive={hasActiveFilters(filters, defaults)}
        />
      </div>
    </AppPageShell>
  );
}
