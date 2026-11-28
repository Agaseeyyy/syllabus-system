import { Suspense } from "react";
import { AlertCircleIcon } from "lucide-react";

import { AdminProgramPlansView } from "@/modules/courses/components/admin-program-plans-view";
import { ProgramPlansLoading } from "@/modules/courses/components/program-plans-loading";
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

async function ProgramPlansCatalog({ searchParams, basePath }: {
  searchParams: Promise<ProgramPlansSearchParams>;
  basePath: string;
}) {
  const { q, programId, sort, page } = await searchParams;
  const query = q?.trim() ?? "";
  const programFilter = programId?.trim() ?? "";
  const sortValue = sort?.trim() ?? "";
  const pageIndex = Math.max(1, Number.parseInt(page ?? "1", 10) || 1);

  const [result, programsResult, optionsResult] = await Promise.all([
    getProgramPlanCatalog({
      q: query || undefined,
      programId: programFilter || undefined,
      sort: sortValue || undefined,
      page: pageIndex,
      pageSize: PROGRAM_PLANS_PAGE_SIZE,
    }),
    getPrograms(),
    getCourseOptions(),
  ]);

  const loadError = result.ok ? null : result.error;
  const pageData = result.ok ? result.data : null;

  const programPlans: ProgramPlanEditTarget[] = pageData?.programs ?? [];
  const programs: ProgramOption[] = programsResult.ok ? programsResult.data : [];
  const courseOptions: CourseOption[] = optionsResult.ok ? optionsResult.data : [];

  return (
    <div className="flex flex-col gap-4">
      {loadError ? (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Unable to load course loads</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      ) : null}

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
        historyHref="/admin/course-load/history"
      />
    </div>
  );
}
