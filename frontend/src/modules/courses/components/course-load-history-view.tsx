"use client";

import { useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { History, Search } from "lucide-react";

import type {
  CourseLoadHistoryPeriod,
  CourseLoadHistoryRow,
} from "@/modules/courses/types/course-load-history";
import type { ProgramOption } from "@/modules/courses/types";
import { Badge } from "@/shared/components/ui/badge";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/shared/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { useDebouncedSearch } from "@/shared/hooks/use-debounced-search";
import { buildQueueHref } from "@/shared/lib/queue-href";
import { queuePaginationProps } from "@/shared/lib/queue-pagination";
import { getOrdinalSuffix } from "@/shared/utils/utils";

type Props = {
  periods: CourseLoadHistoryPeriod[];
  selectedPeriod: CourseLoadHistoryPeriod | null;
  rows: CourseLoadHistoryRow[];
  programs: ProgramOption[];
  total: number;
  page: number;
  pageSize: number;
  query: string;
  programFilter: string;
  academicYear: string;
  semester: string;
  basePath: string;
  showProgramFilter?: boolean;
  showProgramColumn?: boolean;
  /** Extra query params that keep the history tab active. */
  extraParams?: Record<string, string>;
};

export function CourseLoadHistoryView({
  periods,
  selectedPeriod,
  rows,
  programs,
  total,
  page,
  pageSize,
  query,
  programFilter,
  academicYear,
  semester,
  basePath,
  showProgramFilter = true,
  showProgramColumn = true,
  extraParams,
}: Props) {
  const router = useRouter();

  // Filters and paging live in the URL; the server refetches per page. Page is
  // dropped on every filter change so a narrower result starts at page 1.
  const pushHref = useCallback(
    (overrides: Record<string, string | undefined>) => {
      router.push(
        buildQueueHref(basePath, {
          ...extraParams,
          q: query || undefined,
          programId: programFilter || undefined,
          academicYear: academicYear || undefined,
          semester: semester || undefined,
          page: overrides.page,
          ...overrides,
        }),
      );
    },
    [router, basePath, extraParams, query, programFilter, academicYear, semester],
  );

  const [queryDraft, setQueryDraft] = useDebouncedSearch(query, pushHref);

  const sortedPrograms = useMemo(
    () => [...programs].sort((a, b) => a.name.localeCompare(b.name)),
    [programs],
  );

  const columns = useMemo<ColumnDef<CourseLoadHistoryRow>[]>(() => {
    const programColumn: ColumnDef<CourseLoadHistoryRow> = {
      accessorKey: "programName",
      header: "Program",
      cell: ({ row }) => (
        <span className="text-xs font-medium text-muted-foreground">
          {row.original.programName}
        </span>
      ),
    };
    const courseColumn: ColumnDef<CourseLoadHistoryRow> = {
      id: "course",
      header: "Course",
      cell: ({ row }) => (
        <div className="flex flex-col">
          <span className="font-mono text-sm font-semibold text-foreground">
            {row.original.courseCode}
          </span>
          <span className="text-xs text-muted-foreground">
            {row.original.courseTitle}
          </span>
        </div>
      ),
    };
    const yearColumn: ColumnDef<CourseLoadHistoryRow> = {
      id: "yearLevel",
      header: "Year Level",
      cell: ({ row }) => (
        <span className="text-sm text-foreground">
          {row.original.yearLevel.length > 0
            ? row.original.yearLevel
                .map((year) => `${year}${getOrdinalSuffix(year)} Year`)
                .join(", ")
            : "—"}
        </span>
      ),
    };
    const instructorColumn: ColumnDef<CourseLoadHistoryRow> = {
      id: "instructors",
      header: "Instructors",
      cell: ({ row }) =>
        row.original.instructors.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {row.original.instructors.map((instructor) => (
              <Badge key={instructor.id} variant="muted">
                {instructor.name}
              </Badge>
            ))}
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Unassigned</span>
        ),
    };

    return showProgramColumn
      ? [programColumn, courseColumn, yearColumn, instructorColumn]
      : [courseColumn, yearColumn, instructorColumn];
  }, [showProgramColumn]);

  const periodValue = selectedPeriod
    ? `${selectedPeriod.academicYear}|${selectedPeriod.semester}`
    : "";
  const paginationLabel = (start: number, end: number, rowCount: number) =>
    `Showing ${start}–${end} of ${rowCount} course loads`;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <InputGroup className="flex-1">
          <InputGroupAddon>
            <InputGroupText>
              <Search />
            </InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            placeholder="Search course, title, or instructor..."
            value={queryDraft}
            onChange={(event) => setQueryDraft(event.target.value)}
          />
        </InputGroup>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={periodValue}
            onValueChange={(value) => {
              const [nextYear, nextSemester] = value.split("|");
              pushHref({
                academicYear: nextYear,
                semester: nextSemester,
              });
            }}
            disabled={periods.length === 0}
          >
            <SelectTrigger className="w-full sm:w-56">
              <SelectValue placeholder="Select term" />
            </SelectTrigger>
            <SelectContent>
              {periods.map((period) => (
                <SelectItem
                  key={`${period.academicYear}|${period.semester}`}
                  value={`${period.academicYear}|${period.semester}`}
                >
                  {period.academicYear} · {period.semester}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {showProgramFilter ? (
            <Select
              value={programFilter || "all"}
              onValueChange={(value) =>
                pushHref({
                  programId: value === "all" ? undefined : value,
                })
              }
            >
              <SelectTrigger className="w-full sm:w-64">
                <SelectValue placeholder="All programs" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All programs</SelectItem>
                {sortedPrograms.map((program) => (
                  <SelectItem key={program.id} value={program.id}>
                    {program.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
        </div>
      </div>

      {periods.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed p-16 text-center">
          <div className="rounded-2xl border bg-muted/40 p-4">
            <History className="size-8 text-muted-foreground" />
          </div>
          <div className="max-w-sm">
            <p className="text-sm font-semibold text-foreground">
              No historical loads yet
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              A full SIAS sync records the current term here. Past terms need a
              separate backfill.
            </p>
          </div>
        </div>
      ) : (
        <DataTableCard title="Historical course loads">
          <DataTable
            columns={columns}
            data={rows}
            emptyLabel="No course loads match these filters."
            rowCount={total}
            paginationLabel={paginationLabel}
            {...queuePaginationProps(page, pageSize, pushHref)}
          />
        </DataTableCard>
      )}
    </div>
  );
}
