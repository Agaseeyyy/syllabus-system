"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  GraduationCap,
  PlusIcon,
  Search,
  Pencil,
  Hourglass,
} from "lucide-react";

import { CurriculumCreateDialog } from "@/modules/courses/components/curriculum-create-dialog";
import { ViewModeToggle } from "@/modules/courses/components/view-mode-toggle";
import { CurriculumCard } from "./curriculum-card";
import { PaginatedCardGrid } from "./paginated-card-grid";
import {
  getCurriculumColumns,
  type CurriculumSortField,
} from "./curriculum-columns";
import type {
  CurriculumEditTarget,
  CurriculumOption,
} from "@/modules/courses/types/curriculum";
import type { CourseOption } from "@/modules/courses/components/curriculum-course-picker";
import type { ProgramOption } from "@/modules/courses/types";
import { authClient } from "@/shared/lib/auth/auth-client";
import { ROLES } from "@/shared/constants/roles";
import { Button } from "@/shared/components/ui/button";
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
  /** One page of curricula, already filtered and ordered by the server. */
  curricula: CurriculumEditTarget[];
  courseOptions: CourseOption[];
  programs: ProgramOption[];
  total: number;
  page: number;
  pageSize: number;
  query: string;
  programFilter: string;
  statusFilter: string;
  sort: string;
  basePath: string;
};

export function AdminCurriculaView({
  curricula,
  courseOptions,
  programs,
  total,
  page,
  pageSize,
  query,
  programFilter,
  statusFilter,
  sort,
  basePath,
}: Props) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<CurriculumEditTarget | null>(
    null,
  );
  // A display preference, not a query, so it stays out of the URL.
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  // Approval is the chair's job; ADMIN reaches the approve route too. The
  // session is read client-side so no role prop has to be threaded from the
  // shared page wrappers that render this view.
  const { data: session } = authClient.useSession();
  const canApprove =
    session?.user?.role === ROLES.PC || session?.user?.role === ROLES.ADMIN;

  // Search, filters and paging live in the URL; the server refetches per page.
  const pushHref = useCallback(
    (overrides: Record<string, string | undefined>) => {
      router.push(
        buildQueueHref(basePath, {
          q: query || undefined,
          programId: programFilter || undefined,
          status: statusFilter || undefined,
          sort: sort || undefined,
          ...overrides,
        }),
      );
    },
    [router, basePath, query, programFilter, statusFilter, sort],
  );

  const [queryDraft, setQueryDraft] = useDebouncedSearch(query, pushHref);

  const handleSort = useCallback(
    (field: CurriculumSortField) => {
      const current = sort.startsWith(`${field}:`) ? sort.split(":")[1] : undefined;
      pushHref({ sort: `${field}:${current === "asc" ? "desc" : "asc"}`, page: undefined });
    },
    [sort, pushHref],
  );

  const openEdit = useCallback((curriculum: CurriculumOption) => {
    setEditTarget(curriculum as CurriculumEditTarget);
    setCreateOpen(true);
  }, []);

  const columns = useMemo(
    () =>
      getCurriculumColumns({
        onEdit: openEdit,
        sort,
        onSort: handleSort,
        canApprove,
      }),
    [openEdit, sort, handleSort, canApprove],
  );

  const sortedPrograms = useMemo(() => {
    return [...programs].sort((a, b) => a.name.localeCompare(b.name));
  }, [programs]);

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const startRow = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endRow = Math.min(page * pageSize, total);
  const paginationLabel = (start: number, end: number, rowCount: number) =>
    `Showing ${start}–${end} of ${rowCount} curricula`;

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
            placeholder="Search curricula..."
            value={queryDraft}
            onChange={(e) => setQueryDraft(e.target.value)}
          />
        </InputGroup>
        <div className="flex items-center gap-2 shrink-0">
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

          {canApprove ? (
            <Button
              type="button"
              variant={
                statusFilter === "PENDING" ? "accent-ghost" : "outline"
              }
              onClick={() =>
                pushHref({
                  status: statusFilter === "PENDING" ? undefined : "PENDING",
                  page: undefined,
                })
              }
              className="h-9"
              title="Show only curricula pending PC approval"
            >
              <Hourglass className="mr-2 size-4" /> Pending
            </Button>
          ) : null}

          <ViewModeToggle
            viewMode={viewMode}
            onViewModeChange={setViewMode}
          />

          <Button onClick={() => setCreateOpen(true)} className="h-9">
            <PlusIcon className="mr-2 size-4" />
            New Curriculum
          </Button>
        </div>
      </div>

      {curricula.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed p-16 text-center bg-card/10">
          <div className="rounded-2xl bg-muted/40 p-4 border">
            <GraduationCap className="size-8 text-muted-foreground" />
          </div>
          <div className="max-w-sm">
            <p className="text-sm font-semibold text-foreground">
              No curricula found
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Try adjusting your filters or create a new curriculum to get
              started.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setCreateOpen(true)}
            className="mt-2"
          >
            Create a curriculum
          </Button>
        </div>
      ) : (
        <DataTableCard title="Curriculum Records">
          {viewMode === "list" ? (
            <DataTable
              columns={columns}
              data={curricula}
              emptyLabel="No curricula found."
              rowCount={total}
              paginationLabel={paginationLabel}
              {...queuePaginationProps(page, pageSize, pushHref)}
              onRowClick={(row) => openEdit(row.original)}
              renderRowContextMenu={(row) => (
                <ContextMenuContent className="w-44">
                  <ContextMenuItem onClick={() => openEdit(row.original)}>
                    <Pencil className="size-3.5" />
                    <span>Edit Curriculum</span>
                  </ContextMenuItem>
                </ContextMenuContent>
              )}
            />
          ) : (
            <PaginatedCardGrid
              startRow={startRow}
              endRow={endRow}
              totalRows={total}
              itemLabel="curricula"
              pageIndex={page - 1}
              pageCount={pageCount}
              onPageChange={(delta) =>
                pushHref({
                  page: String(Math.min(pageCount, Math.max(1, page + delta))),
                })
              }
            >
              {curricula.map((curriculum) => (
                <CurriculumCard
                  key={curriculum.id}
                  curriculum={curriculum}
                  onView={openEdit}
                  canApprove={canApprove}
                />
              ))}
            </PaginatedCardGrid>
          )}
        </DataTableCard>
      )}

      <CurriculumCreateDialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) setEditTarget(null);
        }}
        courses={courseOptions}
        programs={programs}
        curriculumToEdit={editTarget}
        onSuccess={() => {
          setEditTarget(null);
          router.refresh();
        }}
      />
    </div>
  );
}
