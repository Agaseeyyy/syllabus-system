import { Suspense } from "react";
import { AlertCircleIcon } from "lucide-react";

import { CourseLoadHistoryLoading } from "@/modules/courses/components/course-load-history-loading";
import { CourseLoadHistoryView } from "@/modules/courses/components/course-load-history-view";
import {
  COURSE_LOAD_HISTORY_PAGE_SIZE,
  getCourseLoadHistory,
} from "@/modules/courses/data/get-course-load-history";
import { getPrograms } from "@/modules/courses/data/get-programs";
import type { CourseLoadHistoryPeriod } from "@/modules/courses/types/course-load-history";
import type { ProgramOption } from "@/modules/courses/types";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";

export type CourseLoadHistorySearchParams = {
  q?: string;
  programId?: string;
  academicYear?: string;
  semester?: string;
  page?: string;
};

export default function CourseLoadHistoryPage({
  searchParams,
}: {
  searchParams: Promise<CourseLoadHistorySearchParams>;
}) {
  return (
    <AppPageShell>
      <Suspense fallback={<CourseLoadHistoryLoading />}>
        <CourseLoadHistoryContent searchParams={searchParams} />
      </Suspense>
    </AppPageShell>
  );
}

async function CourseLoadHistoryContent({
  searchParams,
}: {
  searchParams: Promise<CourseLoadHistorySearchParams>;
}) {
  const { q, programId, academicYear, semester, page } = await searchParams;
  const query = q?.trim() ?? "";
  const programFilter = programId?.trim() ?? "";
  const yearFilter = academicYear?.trim() ?? "";
  const semesterFilter = semester?.trim() ?? "";
  const pageIndex = Math.max(1, Number.parseInt(page ?? "1", 10) || 1);

  const [result, programsResult] = await Promise.all([
    getCourseLoadHistory({
      academicYear: yearFilter || undefined,
      semester: semesterFilter || undefined,
      programId: programFilter || undefined,
      q: query || undefined,
      page: pageIndex,
      pageSize: COURSE_LOAD_HISTORY_PAGE_SIZE,
    }),
    getPrograms(),
  ]);

  const loadError = result.ok ? null : result.error;
  const pageData = result.ok ? result.data : null;
  const periods: CourseLoadHistoryPeriod[] = pageData?.periods ?? [];
  const programs: ProgramOption[] = programsResult.ok
    ? programsResult.data
    : [];

  return (
    <div className="flex flex-col gap-4">
      {loadError ? (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Unable to load course load history</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      ) : null}

      <CourseLoadHistoryView
        periods={periods}
        selectedPeriod={pageData?.selectedPeriod ?? null}
        rows={pageData?.rows ?? []}
        programs={programs}
        total={pageData?.total ?? 0}
        page={pageData?.page ?? pageIndex}
        pageSize={pageData?.pageSize ?? COURSE_LOAD_HISTORY_PAGE_SIZE}
        query={query}
        programFilter={programFilter}
        academicYear={yearFilter}
        semester={semesterFilter}
      />
    </div>
  );
}
