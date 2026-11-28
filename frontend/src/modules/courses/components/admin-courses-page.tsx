import { Suspense } from "react";
import { AlertCircleIcon } from "lucide-react";

import { AdminCoursesView } from "@/modules/courses/components/admin-courses-view";
import { CourseLoadHistoryView } from "@/modules/courses/components/course-load-history-view";
import { CourseLoadTermFilter } from "@/modules/courses/components/course-load-term-filter";
import { CoursesLoading } from "@/modules/courses/components/courses-loading";
import { EditCourseLoadButton } from "@/modules/courses/components/edit-course-load-button";
import { MapElectivesButton } from "@/modules/courses/components/map-electives-button";
import { SyncCoursesButton } from "@/modules/courses/components/sync-courses-button";
import { COURSES_PAGE_SIZE, getCourses } from "@/modules/courses/data/get-courses";
import {
  COURSE_LOAD_HISTORY_PAGE_SIZE,
  getCourseLoadHistory,
} from "@/modules/courses/data/get-course-load-history";
import { getCourseOptions } from "@/modules/courses/data/get-course-options";
import { getElectiveMappings } from "@/modules/courses/data/get-elective-mappings";
import { getProgramPlanCatalog } from "@/modules/courses/data/get-program-plan-catalog";
import { getProgramPlans } from "@/modules/courses/data/get-program-plans";
import { getInstructors } from "@/modules/courses/data/get-instructors";
import {
  isGenericElectiveCourse,
  normalizeElectiveCode,
} from "@/modules/courses/utils/elective";
import type { CourseSyllabusActions as CourseSyllabusActionLinks } from "@/modules/courses/types/program-plan";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";

export type CoursesSearchParams = {
  q?: string;
  programId?: string;
  mine?: string;
  sort?: string;
  page?: string;
  academicYear?: string;
  semester?: string;
};

type Props = {
  searchParams: Promise<CoursesSearchParams>;
  /** Where the toolbar writes its filters, e.g. "/admin/courses". */
  basePath: string;
  /** Whether this role can manage course records and instructor assignments. */
  canManageCourses: boolean;
  /** True for roles that hold placements, so the My courses filter is useful. */
  showMineFilter?: boolean;
  /** Program Chairs and admins own the catalog sync; instructors do not. */
  showRpaSync?: boolean;
  /** Program Chairs get the catalog and the load button, not the statistics. */
  showStats?: boolean;
  /** Program Chairs edit their one course load here; admins use the full page. */
  showCourseLoadEdit?: boolean;
  /** The PC has one program, so the plan filter adds no choice. */
  showProgramFilter?: boolean;
  /** Show the shared Current / History tabs, for the PC's one program. */
  showCourseLoadHistory?: boolean;
  syllabusActionsByCourseId?: Record<string, CourseSyllabusActionLinks>;
};

export default function AdminCoursesPage({
  searchParams,
  basePath,
  canManageCourses,
  showMineFilter = false,
  showRpaSync = false,
  showStats = true,
  showCourseLoadEdit = false,
  showProgramFilter = true,
  showCourseLoadHistory = false,
  syllabusActionsByCourseId = {},
}: Props) {
  return (
    <AppPageShell>
      <Suspense fallback={<CoursesLoading showStats={showStats} showProgramFilter={showProgramFilter} />}>
        <CoursesCatalog
          searchParams={searchParams}
          basePath={basePath}
          canManageCourses={canManageCourses}
          showMineFilter={showMineFilter}
          showRpaSync={showRpaSync}
          showStats={showStats}
          showCourseLoadEdit={showCourseLoadEdit}
          showProgramFilter={showProgramFilter}
          showCourseLoadHistory={showCourseLoadHistory}
          syllabusActionsByCourseId={syllabusActionsByCourseId}
        />
      </Suspense>
    </AppPageShell>
  );
}

async function CoursesCatalog({
  searchParams,
  basePath,
  canManageCourses,
  showMineFilter,
  showRpaSync,
  showStats,
  showCourseLoadEdit,
  showProgramFilter,
  showCourseLoadHistory,
  syllabusActionsByCourseId,
}: {
  searchParams: Promise<CoursesSearchParams>;
  basePath: string;
  canManageCourses: boolean;
  showMineFilter: boolean;
  showRpaSync: boolean;
  showStats: boolean;
  showCourseLoadEdit: boolean;
  showProgramFilter: boolean;
  showCourseLoadHistory: boolean;
  syllabusActionsByCourseId: Record<string, CourseSyllabusActionLinks>;
}) {
  const { q, programId, mine, sort, page, academicYear, semester } =
    await searchParams;
  const query = q?.trim() ?? "";
  const programPlanFilter = programId?.trim() ?? "";
  const sortValue = sort?.trim() ?? "";
  const yearFilter = academicYear?.trim() ?? "";
  const semesterFilter = semester?.trim() ?? "";
  const pageIndex = Math.max(1, Number.parseInt(page ?? "1", 10) || 1);
  const mineOn = mine === "1";
  const isHistory =
    showCourseLoadHistory && Boolean(yearFilter && semesterFilter);

  if (isHistory) {
    const historyResult = await getCourseLoadHistory({
      academicYear: yearFilter || undefined,
      semester: semesterFilter || undefined,
      programId: programPlanFilter || undefined,
      q: query || undefined,
      page: pageIndex,
      pageSize: COURSE_LOAD_HISTORY_PAGE_SIZE,
    });
    const historyData = historyResult.ok ? historyResult.data : null;
    const termFilter = (
      <CourseLoadTermFilter
        basePath={basePath}
        periods={historyData?.periods ?? []}
        academicYear={yearFilter}
        semester={semesterFilter}
      />
    );

    return (
      <div className="flex flex-col gap-4">
        {historyResult.ok ? null : (
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertTitle>Unable to load course load history</AlertTitle>
            <AlertDescription>{historyResult.error}</AlertDescription>
          </Alert>
        )}

        <CourseLoadHistoryView
          rows={historyData?.rows ?? []}
          programs={[]}
          total={historyData?.total ?? 0}
          page={historyData?.page ?? pageIndex}
          pageSize={historyData?.pageSize ?? COURSE_LOAD_HISTORY_PAGE_SIZE}
          query={query}
          programFilter={programPlanFilter}
          academicYear={yearFilter}
          semester={semesterFilter}
          basePath={basePath}
          showProgramFilter={false}
          showProgramColumn={false}
          termFilter={termFilter}
        />
      </div>
    );
  }

  const [
    result,
    programPlansResult,
    optionsResult,
    instructorsResult,
    courseLoadResult,
    historyPeriodsResult,
  ] = await Promise.all([
    getCourses({
      q: query || undefined,
      programId: programPlanFilter || undefined,
      sort: sortValue || undefined,
      page: pageIndex,
      pageSize: COURSES_PAGE_SIZE,
      mine: mineOn ? "1" : "0",
    }),
    getProgramPlans(),
    canManageCourses ? getCourseOptions() : Promise.resolve({ ok: true as const, data: [] }),
    canManageCourses ? getInstructors() : Promise.resolve({ ok: true as const, users: [] }),
    showCourseLoadEdit || programPlanFilter
      ? getProgramPlanCatalog({
          programId: programPlanFilter || undefined,
          pageSize: 1,
        })
      : Promise.resolve({ ok: true as const, data: null }),
    showCourseLoadHistory
      ? getCourseLoadHistory({ pageSize: 1 })
      : Promise.resolve(null),
  ]);

  const loadError = result.ok ? null : result.error;
  const instructorsLoadError = instructorsResult.ok
    ? null
    : instructorsResult.error;

  const programPlans = programPlansResult.ok ? programPlansResult.data : [];
  const courseOptions = optionsResult.ok ? optionsResult.data : [];
  const instructors = instructorsResult.ok ? instructorsResult.users : [];
  const pageData = result.ok ? result.data : null;
  const courseLoadPlan = courseLoadResult.ok
    ? (courseLoadResult.data?.programs?.[0] ?? null)
    : null;
  // Keyed by the active term, so it is fetched after the plan identifies the
  // program. A failure hides the action rather than showing an empty editor.
  const electiveMappingsResult = courseLoadPlan
    ? await getElectiveMappings(courseLoadPlan.id)
    : null;

  // The slots a course can be mapped to: generic electives still in the plan,
  // plus slots already mapped (their generic placement disappears after the
  // mapping takes effect).
  const electiveSlots = (() => {
    if (!courseLoadPlan) return [];
    const byCode = new Map<string, { siasCode: string; label: string }>();
    const add = (siasCode: string, label: string) => {
      const key = normalizeElectiveCode(siasCode);
      if (!key || byCode.has(key)) return;
      byCode.set(key, { siasCode, label });
    };

    for (const entry of courseLoadPlan.entries) {
      const course = courseOptions.find((option) => option.id === entry.courseId);
      if (!course || !isGenericElectiveCourse(course)) continue;
      add(
        course.siasCourseCode ?? course.courseCode,
        `${course.courseCode} · ${course.title}`,
      );
    }

    const mappings = electiveMappingsResult?.ok
      ? electiveMappingsResult.data.mappings
      : [];
    for (const mapping of mappings) {
      const key = normalizeElectiveCode(mapping.siasCode);
      const slot = courseOptions.find(
        (option) =>
          normalizeElectiveCode(option.siasCourseCode ?? option.courseCode) === key,
      );
      add(
        mapping.siasCode,
        slot ? `${slot.courseCode} · ${slot.title}` : mapping.siasCode,
      );
    }

    return [...byCode.values()].sort((a, b) => a.siasCode.localeCompare(b.siasCode));
  })();
  const termFilter = showCourseLoadHistory ? (
    <CourseLoadTermFilter
      basePath={basePath}
      periods={historyPeriodsResult?.ok ? historyPeriodsResult.data.periods : []}
      academicYear=""
      semester=""
    />
  ) : null;

  const toolbarActions = showRpaSync ? (
    <>
      {showCourseLoadEdit && courseLoadPlan ? (
        <EditCourseLoadButton plan={courseLoadPlan} courses={courseOptions} />
      ) : null}
      {courseLoadPlan && electiveMappingsResult?.ok ? (
        <MapElectivesButton
          plan={courseLoadPlan}
          courses={courseOptions}
          mappings={electiveMappingsResult.data.mappings}
          termLabel={`${electiveMappingsResult.data.academicYear} · ${electiveMappingsResult.data.semester}`}
        />
      ) : null}
      <SyncCoursesButton />
    </>
  ) : null;

  return (
    <div className="flex flex-col gap-4">
      {loadError ? (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Unable to load courses</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      ) : null}

      {instructorsLoadError ? (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Unable to load instructors</AlertTitle>
          <AlertDescription>{instructorsLoadError}</AlertDescription>
        </Alert>
      ) : null}

      <AdminCoursesView
        courses={pageData?.courses ?? []}
        total={pageData?.total ?? 0}
        page={pageIndex}
        pageSize={pageData?.pageSize ?? COURSES_PAGE_SIZE}
        unassignedCount={pageData?.stats.unassigned ?? 0}
        programPlans={programPlans}
        courseOptions={courseOptions}
        instructors={instructors}
        electiveSlots={electiveSlots}
        electiveProgramId={courseLoadPlan?.id}
        electiveMappings={
          electiveMappingsResult?.ok ? electiveMappingsResult.data.mappings : []
        }
        query={query}
        programPlanFilter={programPlanFilter}
        sort={sortValue}
        mine={mineOn}
        showMineFilter={showMineFilter}
        showStats={showStats}
        showProgramFilter={showProgramFilter}
        termFilter={termFilter}
        toolbarActions={toolbarActions}
        syllabusActionsByCourseId={syllabusActionsByCourseId}
        basePath={basePath}
      />
    </div>
  );
}
