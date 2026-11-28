import { Suspense } from "react";
import { AlertCircleIcon } from "lucide-react";

import { AdminProgramPlansView } from "@/modules/courses/components/admin-program-plans-view";
import { CourseLoadHistoryView } from "@/modules/courses/components/course-load-history-view";
import { CourseLoadTermFilter } from "@/modules/courses/components/course-load-term-filter";
import { ProgramPlansLoading } from "@/modules/courses/components/program-plans-loading";
import {
  COURSE_LOAD_HISTORY_PAGE_SIZE,
  getCourseLoadHistory,
} from "@/modules/courses/data/get-course-load-history";
import {
  PROGRAM_PLANS_PAGE_SIZE,
  getProgramPlanCatalog,
} from "@/modules/courses/data/get-program-plan-catalog";
import { getCourseOptions } from "@/modules/courses/data/get-course-options";
import { getPrograms } from "@/modules/courses/data/get-programs";
import type { CourseOption } from "@/modules/courses/components/program-course-picker";
import type { ProgramPlanEditTarget } from "@/modules/courses/types/program-plan";
import type { ProgramOption } from "@/modules/courses/types";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";

export type ProgramPlansSearchParams = {
  q?: string;
  programId?: string;
  sort?: string;
  page?: string;
  academicYear?: string;
  semester?: string;
};

type Props = {
  searchParams: Promise<ProgramPlansSearchParams>;
  /** Where the toolbar writes its filters, e.g. "/admin/course-load". */
  basePath: string;
};

export default function AdminProgramPlansPage({ searchParams, basePath }: Props) {
  return (
    <AppPageShell>
      <Suspense fallback={<ProgramPlansLoading />}>
        <ProgramPlansCatalog searchParams={searchParams} basePath={basePath} />
      </Suspense>
    </AppPageShell>
  );
}

async function ProgramPlansCatalog({
  searchParams,
  basePath,
}: {
  searchParams: Promise<ProgramPlansSearchParams>;
  basePath: string;
}) {
  const { q, programId, sort, page, academicYear, semester } =
    await searchParams;
  const query = q?.trim() ?? "";
  const programFilter = programId?.trim() ?? "";
  const sortValue = sort?.trim() ?? "";
  const yearFilter = academicYear?.trim() ?? "";
  const semesterFilter = semester?.trim() ?? "";
  const pageIndex = Math.max(1, Number.parseInt(page ?? "1", 10) || 1);
  const isHistory = Boolean(yearFilter && semesterFilter);

  const [plansResult, programsResult, optionsResult, historyResult] =
    await Promise.all([
      isHistory
        ? Promise.resolve(null)
        : getProgramPlanCatalog({
            q: query || undefined,
            programId: programFilter || undefined,
            sort: sortValue || undefined,
            page: pageIndex,
            pageSize: PROGRAM_PLANS_PAGE_SIZE,
          }),
      getPrograms(),
      isHistory ? Promise.resolve(null) : getCourseOptions(),
      getCourseLoadHistory(
        isHistory
          ? {
              academicYear: yearFilter,
              semester: semesterFilter,
              programId: programFilter || undefined,
              q: query || undefined,
              page: pageIndex,
              pageSize: COURSE_LOAD_HISTORY_PAGE_SIZE,
            }
          : { pageSize: 1 },
      ),
    ]);

  const loadError = plansResult
    ? plansResult.ok
      ? null
      : plansResult.error
    : historyResult
      ? historyResult.ok
        ? null
        : historyResult.error
      : null;
  const pageData = plansResult?.ok ? plansResult.data : null;
  const historyData = historyResult?.ok ? historyResult.data : null;
  const periods = historyData?.periods ?? [];
  const programPlans: ProgramPlanEditTarget[] = pageData?.programs ?? [];
  const programs: ProgramOption[] = programsResult.ok
    ? programsResult.data
    : [];
  const courseOptions: CourseOption[] = optionsResult?.ok
    ? optionsResult.data
    : [];

  const termFilter = (
    <CourseLoadTermFilter
      basePath={basePath}
      periods={periods}
      academicYear={yearFilter}
      semester={semesterFilter}
      programId={programFilter || undefined}
    />
  );

  return (
    <div className="flex flex-col gap-4">
      {loadError ? (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>
            {isHistory
              ? "Unable to load course load history"
              : "Unable to load course loads"}
          </AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      ) : null}

      {isHistory ? (
        <CourseLoadHistoryView
          rows={historyData?.rows ?? []}
          programs={programs}
          total={historyData?.total ?? 0}
          page={historyData?.page ?? pageIndex}
          pageSize={historyData?.pageSize ?? COURSE_LOAD_HISTORY_PAGE_SIZE}
          query={query}
          programFilter={programFilter}
          academicYear={yearFilter}
          semester={semesterFilter}
          basePath={basePath}
          showProgramColumn={!programFilter}
          termFilter={termFilter}
        />
      ) : (
        <AdminProgramPlansView
          programPlans={programPlans}
          courseOptions={courseOptions}
          programs={programs}
          total={pageData?.total ?? 0}
          page={pageIndex}
          pageSize={pageData?.pageSize ?? PROGRAM_PLANS_PAGE_SIZE}
          query={query}
          programFilter={programFilter}
          sort={sortValue}
          basePath={basePath}
          termFilter={termFilter}
        />
      )}
    </div>
  );
}
