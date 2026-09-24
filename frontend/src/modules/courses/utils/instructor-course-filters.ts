import type { InstructorCourse, InstructorCourseCurriculum } from "@/modules/courses/types/course";
import { normalizeSemesterValue } from "@/modules/courses/lib/schemas";
import { SEMESTER_ORDER } from "@/modules/courses/utils/academic-term";

export const ALL_FILTER_VALUE = "all";

export type InstructorCourseFilters = {
  semester: string;
  curriculumId: string;
  yearLevel: string;
};

export type InstructorCourseSearchParams = {
  semester?: string | string[];
  curriculum?: string | string[];
  year?: string | string[];
};

function firstParam(value: string | string[] | undefined) {
  const single = Array.isArray(value) ? value[0] : value;
  return typeof single === "string" && single.trim() ? single.trim() : undefined;
}

/**
 * Defaults the semester filter to the active term, but only when the instructor
 * teaches in that term. Otherwise the page would load as an empty account.
 */
export function getDefaultSemesterFilter(
  courses: InstructorCourse[],
  activeSemester: string | null,
) {
  if (!activeSemester) return ALL_FILTER_VALUE;
  const normalized = normalizeSemesterValue(activeSemester);

  const hasPlacementInActiveTerm = courses.some((course) =>
    course.curriculum.some((entry) => normalizeSemesterValue(entry.semester) === normalized),
  );

  return hasPlacementInActiveTerm ? normalized : ALL_FILTER_VALUE;
}

/**
 * Reads the toolbar filters from the URL. A missing parameter keeps the default,
 * which is the active semester, so an instructor lands on the term they teach now.
 */
export function parseInstructorCourseFilters(
  params: InstructorCourseSearchParams,
  defaults: InstructorCourseFilters,
): InstructorCourseFilters {
  const year = firstParam(params.year);
  const isYearLevel = year !== undefined && /^\d$/.test(year);

  return {
    semester: firstParam(params.semester) ?? defaults.semester,
    curriculumId: firstParam(params.curriculum) ?? defaults.curriculumId,
    yearLevel: isYearLevel ? year : defaults.yearLevel,
  };
}

function matchesPlacement(entry: InstructorCourseCurriculum, filters: InstructorCourseFilters) {
  if (filters.curriculumId !== ALL_FILTER_VALUE && entry.curriculumId !== filters.curriculumId) {
    return false;
  }
  if (
    filters.yearLevel !== ALL_FILTER_VALUE &&
    !entry.yearLevel.includes(Number(filters.yearLevel))
  ) {
    return false;
  }
  if (
    filters.semester !== ALL_FILTER_VALUE &&
    normalizeSemesterValue(entry.semester) !== filters.semester
  ) {
    return false;
  }
  return true;
}

export function filterInstructorCourses(
  courses: InstructorCourse[],
  filters: InstructorCourseFilters,
): InstructorCourse[] {
  const isUnfiltered =
    filters.semester === ALL_FILTER_VALUE &&
    filters.curriculumId === ALL_FILTER_VALUE &&
    filters.yearLevel === ALL_FILTER_VALUE;

  return courses.flatMap((course) => {
    // A course without a placement has no semester, curriculum, or year level to match.
    if (course.curriculum.length === 0) return isUnfiltered ? [course] : [];

    const entries = course.curriculum.filter((entry) => matchesPlacement(entry, filters));
    return entries.length > 0 ? [{ ...course, curriculum: entries }] : [];
  });
}

function uniqueSorted(values: string[]) {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

export function collectSemesterOptions(courses: InstructorCourse[]) {
  const stored = courses.flatMap((course) => course.curriculum.map((entry) => entry.semester));
  const normalized = uniqueSorted(stored.map(normalizeSemesterValue));

  // Keep the taught terms in calendar order; anything unexpected sorts after them.
  return [
    ...SEMESTER_ORDER.filter((semester) => normalized.includes(semester)),
    ...normalized.filter((semester) => !SEMESTER_ORDER.includes(semester)),
  ];
}

export function collectCurriculumOptions(courses: InstructorCourse[]) {
  const byId = new Map<string, string>();
  for (const course of courses) {
    for (const entry of course.curriculum) {
      byId.set(entry.curriculumId, entry.curriculum.name);
    }
  }
  return [...byId]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function collectYearLevelOptions(courses: InstructorCourse[]) {
  const levels = new Set<number>();
  for (const course of courses) {
    for (const entry of course.curriculum) {
      for (const level of entry.yearLevel) levels.add(level);
    }
  }
  return [...levels].sort((a, b) => a - b);
}

export function hasActiveFilters(filters: InstructorCourseFilters, defaults: InstructorCourseFilters) {
  return (
    filters.semester !== defaults.semester ||
    filters.curriculumId !== defaults.curriculumId ||
    filters.yearLevel !== defaults.yearLevel
  );
}
