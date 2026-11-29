"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { Search } from "lucide-react";

import type { CourseLoadHistoryRow } from "@/modules/courses/types/course-load-history";
import type { ProgramOption } from "@/modules/courses/types";
import { CourseLoadHistoryCard } from "@/modules/courses/components/course-load-history-card";
import { ViewModeToggle } from "@/modules/courses/components/view-mode-toggle";
import { PaginatedCardGrid } from "@/modules/courses/components/paginated-card-grid";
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
  /** The shared Current / past-term selector, rendered in this toolbar. */
  termFilter?: ReactNode;
};

export function CourseLoadHistoryView({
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
  termFilter,
}: Props) {
  const router = useRouter();
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  // Filters and paging live in the URL; the server refetches per page. Page is
  // dropped on every filter change so a narrower result starts at page 1.
  const pushHref = useCallback(
    (overrides: Record<string, string | undefined>) => {
      router.push(
        buildQueueHref(basePath, {
          q: query || undefined,
          programId: programFilter || undefined,
          academicYear: academicYear || undefined,
          semester: semester || undefined,
          page: overrides.page,
          ...overrides,
        }),
      );
    },
    [router, basePath, query, programFilter, academicYear, semester],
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

  const paginationLabel = (start: number, end: number, rowCount: number) =>
    `Showing ${start}–${end} of ${rowCount} course loads`;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const startRow = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endRow = Math.min(page * pageSize, total);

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
          {termFilter}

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

          <ViewModeToggle
            viewMode={viewMode}
            onViewModeChange={setViewMode}
          />
        </div>
      </div>

      <DataTableCard title="Historical course loads">
        {viewMode === "list" ? (
          <DataTable
            columns={columns}
            data={rows}
            emptyLabel="No course loads match these filters."
            rowCount={total}
            paginationLabel={paginationLabel}
            {...queuePaginationProps(page, pageSize, pushHref)}
          />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            No course loads match these filters.
          </p>
        ) : (
          <PaginatedCardGrid
            startRow={startRow}
            endRow={endRow}
            totalRows={total}
            itemLabel="course loads"
            pageIndex={page - 1}
            pageCount={pageCount}
            onPageChange={(delta) =>
              pushHref({
                page: String(
                  Math.min(pageCount, Math.max(1, page + delta)),
                ),
              })
            }
          >
            {rows.map((row) => (
              <CourseLoadHistoryCard
                key={row.id}
                row={row}
                showProgram={showProgramColumn}
              />
            ))}
          </PaginatedCardGrid>
        )}
      </DataTableCard>
    </div>
  );
}
