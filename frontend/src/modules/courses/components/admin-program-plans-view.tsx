"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  GraduationCap,
  History,
  Search,
  Pencil,
} from "lucide-react";

import { ProgramPlanEditDialog } from "@/modules/courses/components/program-plan-edit-dialog";
import { ViewModeToggle } from "@/modules/courses/components/view-mode-toggle";
import { ProgramPlanCard } from "./program-plan-card";
import { PaginatedCardGrid } from "./paginated-card-grid";
import {
  getProgramPlanColumns,
  type ProgramPlanSortField,
} from "./program-plan-columns";
import type {
  ProgramPlanEditTarget,
  ProgramPlanOption,
} from "@/modules/courses/types/program-plan";
import type { CourseOption } from "@/modules/courses/components/program-course-picker";
import type { ProgramOption } from "@/modules/courses/types";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupText,
  InputGroupInput,
} from "@/shared/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Button } from "@/shared/components/ui/button";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import {
  ContextMenuContent,
  ContextMenuItem,
} from "@/shared/components/ui/context-menu";
import { buildQueueHref } from "@/shared/lib/queue-href";
import { queuePaginationProps } from "@/shared/lib/queue-pagination";
import { useDebouncedSearch } from "@/shared/hooks/use-debounced-search";

type Props = {
  /** One page of program plans, already filtered and ordered by the server. */
  programPlans: ProgramPlanEditTarget[];
  courseOptions: CourseOption[];
  programs: ProgramOption[];
  total: number;
  page: number;
  pageSize: number;
  query: string;
  programFilter: string;
  sort: string;
  basePath: string;
  historyHref?: string;
};

export function AdminProgramPlansView({
  programPlans,
  courseOptions,
  programs,
  total,
  page,
  pageSize,
  query,
  programFilter,
  sort,
  basePath,
  historyHref,
}: Props) {
  const router = useRouter();
  const [editTarget, setEditTarget] = useState<ProgramPlanEditTarget | null>(
    null,
  );
  // A display preference, not a query, so it stays out of the URL.
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  // Search, filters and paging live in the URL; the server refetches per page.
  const pushHref = useCallback(
    (overrides: Record<string, string | undefined>) => {
      router.push(
        buildQueueHref(basePath, {
          q: query || undefined,
          programId: programFilter || undefined,
          sort: sort || undefined,
          ...overrides,
        }),
      );
    },
    [router, basePath, query, programFilter, sort],
  );

  const [queryDraft, setQueryDraft] = useDebouncedSearch(query, pushHref);

  const handleSort = useCallback(
    (field: ProgramPlanSortField) => {
      const current = sort.startsWith(`${field}:`) ? sort.split(":")[1] : undefined;
      pushHref({ sort: `${field}:${current === "asc" ? "desc" : "asc"}`, page: undefined });
    },
    [sort, pushHref],
  );

  const openEdit = useCallback((programPlan: ProgramPlanOption) => {
    setEditTarget(programPlan as ProgramPlanEditTarget);
  }, []);

  const columns = useMemo(
    () => getProgramPlanColumns({ onEdit: openEdit, sort, onSort: handleSort }),
    [openEdit, sort, handleSort],
  );

  const sortedPrograms = useMemo(() => {
    return [...programs].sort((a, b) => a.name.localeCompare(b.name));
  }, [programs]);

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const startRow = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endRow = Math.min(page * pageSize, total);
  const paginationLabel = (start: number, end: number, rowCount: number) =>
    `Showing ${start}–${end} of ${rowCount} program plans`;

  return (
    <div className="flex flex-col gap-6">
      {/* Search & Program Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <InputGroup className="flex-1">
          <InputGroupAddon>
            <InputGroupText>
              <Search />
            </InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            placeholder="Search program plans..."
            value={queryDraft}
            onChange={(e) => setQueryDraft(e.target.value)}
          />
        </InputGroup>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-64">
            <Select
              value={programFilter || "all"}
              onValueChange={(value) =>
                pushHref({
                  programId: value === "all" ? undefined : value,
                  page: undefined,
                })
              }
            >
              <SelectTrigger className="w-full sm:w-64">
                <SelectValue placeholder="All Programs" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Programs</SelectItem>
                {sortedPrograms.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <ViewModeToggle
            viewMode={viewMode}
            onViewModeChange={setViewMode}
          />

          {historyHref ? (
            <Button asChild variant="outline" className="h-9">
              <Link href={historyHref}>
                <History className="size-4" />
                History
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      {programPlans.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed p-16 text-center bg-card/10">
          <div className="rounded-2xl bg-muted/40 p-4 border">
            <GraduationCap className="size-8 text-muted-foreground" />
          </div>
          <div className="max-w-sm">
            <p className="text-sm font-semibold text-foreground">
              No course loads found
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Try adjusting your filters.
            </p>
          </div>
        </div>
      ) : (
        <DataTableCard title="Course load records">
          {viewMode === "list" ? (
            <DataTable
              columns={columns}
              data={programPlans}
              emptyLabel="No course loads found."
              rowCount={total}
              paginationLabel={paginationLabel}
              {...queuePaginationProps(page, pageSize, pushHref)}
              onRowClick={(row) => openEdit(row.original)}
              renderRowContextMenu={(row) => (
                <ContextMenuContent className="w-44">
                  <ContextMenuItem onClick={() => openEdit(row.original)}>
                    <Pencil className="size-3.5" />
                    <span>Edit course load</span>
                  </ContextMenuItem>
                </ContextMenuContent>
              )}
            />
          ) : (
            <PaginatedCardGrid
              startRow={startRow}
              endRow={endRow}
              totalRows={total}
              itemLabel="program plans"
              pageIndex={page - 1}
              pageCount={pageCount}
              onPageChange={(delta) =>
                pushHref({
                  page: String(Math.min(pageCount, Math.max(1, page + delta))),
                })
              }
            >
              {programPlans.map((programPlan) => (
                <ProgramPlanCard
                  key={programPlan.id}
                  programPlan={programPlan}
                  onView={openEdit}
                />
              ))}
            </PaginatedCardGrid>
          )}
        </DataTableCard>
      )}

      {editTarget ? (
        <ProgramPlanEditDialog
          open={Boolean(editTarget)}
          onOpenChange={(open) => {
            if (!open) setEditTarget(null);
          }}
          courses={courseOptions}
          planToEdit={editTarget}
          onSuccess={() => {
            setEditTarget(null);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
