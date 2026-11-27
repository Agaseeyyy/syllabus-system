import { Suspense } from "react";
import { AlertCircleIcon } from "lucide-react";

import { AdminCoursesView } from "@/modules/courses/components/admin-courses-view";
import { CoursesLoading } from "@/modules/courses/components/courses-loading";
import { RpaSyncCard } from "@/modules/courses/components/rpa-sync-card";
import { getRpaSyncStatus } from "@/modules/courses/data/get-rpa-sync-status";
import { COURSES_PAGE_SIZE, getCourses } from "@/modules/courses/data/get-courses";
import { getCourseOptions } from "@/modules/courses/data/get-course-options";
import { getProgramPlans } from "@/modules/courses/data/get-program-plans";
import { getInstructors } from "@/modules/courses/data/get-instructors";
import type { CourseSyllabusActions as CourseSyllabusActionLinks } from "@/modules/courses/types/program-plan";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";

export type CoursesSearchParams = {
  q?: string;
  programId?: string;
  mine?: string;
  sort?: string;
  page?: string;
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
  syllabusActionsByCourseId?: Record<string, CourseSyllabusActionLinks>;
};

export default function AdminCoursesPage({
  searchParams,
  basePath,
  canManageCourses,
  showMineFilter = false,
  showRpaSync = false,
  syllabusActionsByCourseId = {},
}: Props) {
  return (
    <AppPageShell>
      <Suspense fallback={<CoursesLoading />}>
        <CoursesCatalog
          searchParams={searchParams}
          basePath={basePath}
          canManageCourses={canManageCourses}
          showMineFilter={showMineFilter}
          showRpaSync={showRpaSync}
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
  syllabusActionsByCourseId,
}: {
  searchParams: Promise<CoursesSearchParams>;
  basePath: string;
  canManageCourses: boolean;
  showMineFilter: boolean;
  showRpaSync: boolean;
  syllabusActionsByCourseId: Record<string, CourseSyllabusActionLinks>;
}) {
  const { q, programId, mine, sort, page } = await searchParams;
  const query = q?.trim() ?? "";
  const programPlanFilter = programId?.trim() ?? "";
  const sortValue = sort?.trim() ?? "";
  const pageIndex = Math.max(1, Number.parseInt(page ?? "1", 10) || 1);
  const mineOn = mine === "1";

  const [
    result,
    programPlansResult,
    optionsResult,
    instructorsResult,
    syncStatusResult,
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
    showRpaSync ? getRpaSyncStatus() : Promise.resolve({ ok: true as const, data: null }),
  ]);

  const loadError = result.ok ? null : result.error;
  const instructorsLoadError = instructorsResult.ok
    ? null
    : instructorsResult.error;

  const programPlans = programPlansResult.ok ? programPlansResult.data : [];
  const courseOptions = optionsResult.ok ? optionsResult.data : [];
  const instructors = instructorsResult.ok ? instructorsResult.users : [];
  const pageData = result.ok ? result.data : null;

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

      {showRpaSync ? (
        <RpaSyncCard
          status={syncStatusResult.ok ? syncStatusResult.data : null}
          error={syncStatusResult.ok ? undefined : syncStatusResult.error}
        />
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
        query={query}
        programPlanFilter={programPlanFilter}
        sort={sortValue}
        mine={mineOn}
        showMineFilter={showMineFilter}
        syllabusActionsByCourseId={syllabusActionsByCourseId}
        basePath={basePath}
      />
    </div>
  );
}
