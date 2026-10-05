import { Suspense } from "react";
import { AlertCircleIcon } from "lucide-react";

import { AdminCurriculaView } from "@/modules/courses/components/admin-curricula-view";
import { CurriculaLoading } from "@/modules/courses/components/curricula-loading";
import {
  CURRICULA_PAGE_SIZE,
  getCurriculumCatalog,
} from "@/modules/courses/data/get-curriculum-catalog";
import { getCourseOptions } from "@/modules/courses/data/get-course-options";
import { getPrograms } from "@/modules/courses/data/get-programs";
import type { CourseOption } from "@/modules/courses/components/curriculum-course-picker";
import type { CurriculumEditTarget } from "@/modules/courses/types/curriculum";
import type { ProgramOption } from "@/modules/courses/types";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";

export type CurriculaSearchParams = {
  q?: string;
  programId?: string;
  status?: string;
  sort?: string;
  page?: string;
};

type Props = {
  searchParams: Promise<CurriculaSearchParams>;
  /** Where the toolbar writes its filters, e.g. "/admin/curricula". */
  basePath: string;
};

export default function AdminCurriculaPage({ searchParams, basePath }: Props) {
  return (
    <AppPageShell>
      <Suspense fallback={<CurriculaLoading />}>
        <CurriculaCatalog searchParams={searchParams} basePath={basePath} />
      </Suspense>
    </AppPageShell>
  );
}

async function CurriculaCatalog({ searchParams, basePath }: {
  searchParams: Promise<CurriculaSearchParams>;
  basePath: string;
}) {
  const { q, programId, status, sort, page } = await searchParams;
  const query = q?.trim() ?? "";
  const programFilter = programId?.trim() ?? "";
  const statusFilter = status?.trim() ?? "";
  const sortValue = sort?.trim() ?? "";
  const pageIndex = Math.max(1, Number.parseInt(page ?? "1", 10) || 1);

  const [result, programsResult, optionsResult] = await Promise.all([
    getCurriculumCatalog({
      q: query || undefined,
      programId: programFilter || undefined,
      sort: sortValue || undefined,
      page: pageIndex,
      pageSize: CURRICULA_PAGE_SIZE,
      status: statusFilter || undefined,
    }),
    getPrograms(),
    getCourseOptions(),
  ]);

  const loadError = result.ok ? null : result.error;
  const pageData = result.ok ? result.data : null;

  const curricula: CurriculumEditTarget[] = pageData?.curricula ?? [];
  const programs: ProgramOption[] = programsResult.ok ? programsResult.data : [];
  const courseOptions: CourseOption[] = optionsResult.ok ? optionsResult.data : [];

  return (
    <div className="flex flex-col gap-4">
      {loadError ? (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Unable to load curricula</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      ) : null}

      <AdminCurriculaView
        curricula={curricula}
        courseOptions={courseOptions}
        programs={programs}
        total={pageData?.total ?? 0}
        page={pageIndex}
        pageSize={pageData?.pageSize ?? CURRICULA_PAGE_SIZE}
        query={query}
        programFilter={programFilter}
        statusFilter={statusFilter}
        sort={sortValue}
        basePath={basePath}
      />
    </div>
  );
}
