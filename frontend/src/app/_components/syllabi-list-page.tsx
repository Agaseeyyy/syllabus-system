import type { Metadata } from "next";
import { Suspense } from "react";

import { getProgramPlans } from "@/modules/courses/data/get-program-plans";
import { getSettings } from "@/modules/settings/data/get-settings";
import { SyllabiDataTable } from "@/modules/syllabus/components/instructor-syllabus-list/syllabi-data-table";
import { SyllabiListLoading } from "@/modules/syllabus/components/instructor-syllabus-list/syllabi-list-loading";
import {
  getSyllabusListPage,
  SYLLABI_LIST_PAGE_SIZE,
} from "@/modules/syllabus/data/get-syllabus-list-page";
import {
  SYLLABI_DEFAULT_SORT,
  SYLLABI_SORT_FIELDS,
  SYLLABI_STATUS_VALUES,
} from "@/modules/syllabus/types/syllabi-list";
import type {
  SyllabiListState,
  SyllabiScope,
  SyllabiSortField,
  SyllabiStatusFilter,
} from "@/modules/syllabus/types/syllabi-list";
import { getTemplates } from "@/modules/templates/data/get-templates";
import { AppPageShell } from "@/shared/components/layouts/app-page-shell";
import { requireUser } from "@/shared/lib/auth/require-user";
import type { InstructorSyllabusStatus } from "@/shared/types/instructor-syllabus";

export function syllabiListMetadata(titleSuffix: string): Metadata {
  return {
    title: `Syllabi List | ${titleSuffix}`,
    description: "View course syllabi across programs and academic terms.",
  };
}

export type SyllabiListSearchParams = {
  scope?: string;
  q?: string;
  status?: string;
  ay?: string;
  semester?: string;
  sort?: string;
  page?: string;
};

function normalizeSort(value: string | undefined): string {
  const [field, direction] = (value ?? "").split(":");
  if (!(SYLLABI_SORT_FIELDS as readonly string[]).includes(field)) {
    return SYLLABI_DEFAULT_SORT;
  }
  return `${field as SyllabiSortField}:${direction === "desc" ? "desc" : "asc"}`;
}

// Legacy rows store "1st"/"2nd"; settings and list facets use the full names.
function normalizeSemester(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (value === "1st") return "1st Semester";
  if (value === "2nd") return "2nd Semester";
  return value;
}

/** Shared syllabus list; only route metadata and the role differ. */
export function SyllabiListPage({
  searchParams,
}: {
  searchParams: Promise<SyllabiListSearchParams>;
}) {
  return (
    <AppPageShell>
      <Suspense fallback={<SyllabiListLoading />}>
        <SyllabiListContent searchParams={searchParams} />
      </Suspense>
    </AppPageShell>
  );
}

export async function SyllabiListContent({
  searchParams,
}: {
  searchParams: Promise<SyllabiListSearchParams>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  const [settingsResult, templatesResult, programPlansResult] = await Promise.all([
    getSettings(),
    getTemplates(),
    getProgramPlans(),
  ]);

  if (!templatesResult.ok) {
    console.error("Failed to load templates:", templatesResult.error);
  }
  if (!programPlansResult.ok) {
    console.error("Failed to load programPlans:", programPlansResult.error);
  }

  const settings = settingsResult.ok ? settingsResult.data : undefined;
  const scope: SyllabiScope = params.scope === "all" ? "all" : "mine";
  const status: SyllabiStatusFilter =
    params.status &&
    (SYLLABI_STATUS_VALUES as readonly string[]).includes(params.status)
      ? (params.status as InstructorSyllabusStatus)
      : "all";
  const sort = normalizeSort(params.sort);

  // "all" is an explicit URL choice; otherwise the current settings term wins.
  const requestedAy = params.ay?.trim() || undefined;
  const academicYear =
    requestedAy === "all"
      ? "all"
      : requestedAy || settings?.academicYear?.trim() || "all";
  const requestedSemester = normalizeSemester(params.semester?.trim());
  const semester =
    requestedSemester === "all"
      ? "all"
      : (requestedSemester ?? normalizeSemester(settings?.semester) ?? "all");

  const query = params.q?.trim() || undefined;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);

  // Server-driven: the API filters, sorts, and paginates; the response also
  // carries the scope counts and the filter options for this term.
  const result = await getSyllabusListPage({
    scope,
    q: query,
    status: status === "all" ? undefined : status,
    academicYear: academicYear === "all" ? undefined : academicYear,
    semester: semester === "all" ? undefined : semester,
    sort,
    page,
    pageSize: SYLLABI_LIST_PAGE_SIZE,
  });

  if (!result.ok) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
        <p className="text-sm font-medium text-destructive">
          Failed to load syllabi
        </p>
        <p className="text-xs text-muted-foreground">
          {result.error ?? "An unexpected error occurred. Please try again."}
        </p>
      </div>
    );
  }

  const state: SyllabiListState = {
    scope,
    q: query ?? "",
    status,
    academicYear,
    semester,
    sort,
  };
  const templates = templatesResult.ok ? templatesResult.data.templates : [];
  const programPlans = programPlansResult.ok ? programPlansResult.data : [];
  const {
    syllabi,
    total,
    page: currentPage,
    pageSize,
    counts,
    academicYears,
    semesters,
  } = result.data;

  return (
    <SyllabiDataTable
      data={syllabi}
      total={total}
      page={currentPage}
      pageSize={pageSize}
      counts={counts}
      academicYears={academicYears}
      semesters={semesters}
      query={state}
      templates={templates}
      programPlans={programPlans}
      currentUserId={user.user.id}
    />
  );
}
