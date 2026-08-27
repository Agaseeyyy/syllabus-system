"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  GraduationCap,
  PlusIcon,
  LayoutGrid,
  List,
  Search,
  Pencil,
} from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";

import { CurriculumCreateDialog } from "@/modules/courses/components/curriculum-create-dialog";
import { CurriculumCard } from "./curriculum-card";
import { useCurriculumFilters } from "@/modules/courses/hooks/use-curriculum-filters";
import type {
  AdminCourse,
  CurriculumEditTarget,
  CurriculumOption,
} from "@/modules/courses/types/curriculum";
import type { ProgramOption } from "@/modules/courses/types";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { StatusBadge } from "@/shared/components/data-display/status-badge";
import { SortableHeader } from "@/shared/components/data-display/sortable-header";
import {
  ContextMenuContent,
  ContextMenuItem,
} from "@/shared/components/ui/context-menu";

interface AdminCurriculaViewProps {
  courses: AdminCourse[];
  curricula: CurriculumEditTarget[];
  programs: ProgramOption[];
}

const PAGE_SIZE = 9;

export function AdminCurriculaView({
  courses,
  curricula,
  programs,
}: AdminCurriculaViewProps) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<CurriculumEditTarget | null>(
    null,
  );
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  });

  const {
    searchQuery,
    setSearchQuery,
    selectedProgram,
    setSelectedProgram,
    viewMode,
    setViewMode,
    filteredCurricula,
  } = useCurriculumFilters(curricula);

  // Column definitions with interactive sorting headers
  const columns = useMemo<ColumnDef<CurriculumOption>[]>(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => (
          <SortableHeader column={column}>Curriculum Name</SortableHeader>
        ),
        cell: ({ row }) => (
          <span className="font-semibold text-foreground transition-colors">
            {row.original.name}
          </span>
        ),
      },
      {
        id: "program",
        header: ({ column }) => (
          <SortableHeader column={column}>Program</SortableHeader>
        ),
        cell: ({ row }) => (
          <span className="text-muted-foreground text-xs font-medium">
            {row.original.program?.name ?? "N/A"}
          </span>
        ),
      },
      {
        id: "coursesMapped",
        header: ({ column }) => (
          <SortableHeader column={column}>Courses Mapped</SortableHeader>
        ),
        cell: ({ row }) => {
          const courseCount = row.original._count?.courses ?? 0;
          return (
            <span className="font-mono text-foreground font-bold">
              {courseCount}
            </span>
          );
        },
      },
      {
        id: "status",
        header: () => <div className="text-right">Status</div>,
        cell: () => (
          <div className="text-right">
            <StatusBadge status="Active" />
          </div>
        ),
      },
      {
        id: "actions",
        header: () => <div className="text-right">Actions</div>,
        cell: ({ row }) => (
          <div className="text-right">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setEditTarget(row.original as CurriculumEditTarget);
                setCreateOpen(true);
              }}
              className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
              title="Edit curriculum"
            >
              <Pencil className="size-3.5" />
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  const sortedPrograms = useMemo(() => {
    return [...programs].sort((a, b) => a.name.localeCompare(b.name));
  }, [programs]);

  const totalRows = filteredCurricula.length;
  const pageCount = Math.max(1, Math.ceil(totalRows / pagination.pageSize));
  const startRow = pagination.pageIndex * pagination.pageSize + 1;
  const endRow = Math.min(
    (pagination.pageIndex + 1) * pagination.pageSize,
    totalRows,
  );
  const pageRows = filteredCurricula.slice(startRow - 1, endRow);
  const paginationLabel = (start: number, end: number, total: number) =>
    `Showing ${start}–${end} of ${total} curricula`;

  return (
    <div className="flex flex-col gap-6">
      {/* Search & Program Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search curricula..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 bg-card/25"
          />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-full sm:w-64">
            <Select
              value={selectedProgram}
              onValueChange={setSelectedProgram}
            >
              <SelectTrigger className="w-full sm:w-64 bg-card/25">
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

          <div className="flex items-center border rounded-lg p-0.5 bg-card/25 shrink-0 select-none">
            <Button
              type="button"
              variant={viewMode === "list" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setViewMode("list")}
              className="h-8 w-8 p-0 rounded-md"
              title="Table View"
            >
              <List className="size-4 text-muted-foreground" />
            </Button>
            <Button
              type="button"
              variant={viewMode === "grid" ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setViewMode("grid")}
              className="h-8 w-8 p-0 rounded-md"
              title="Grid View"
            >
              <LayoutGrid className="size-4 text-muted-foreground" />
            </Button>
          </div>

          <Button onClick={() => setCreateOpen(true)} className="h-9">
            <PlusIcon className="mr-2 size-4" />
            New Curriculum
          </Button>
        </div>
      </div>

      {filteredCurricula.length === 0 ? (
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
        <DataTableCard title="Curriculum Records" className="p-0">
          {viewMode === "list" ? (
            <DataTable
              columns={columns}
              data={filteredCurricula}
              emptyLabel="No curricula found."
              pageSize={PAGE_SIZE}
              pagination={pagination}
              onPaginationChange={setPagination}
              paginationLabel={paginationLabel}
              onRowClick={(row) => {
                setEditTarget(row.original as CurriculumEditTarget);
                setCreateOpen(true);
              }}
              renderRowContextMenu={(row) => (
                <ContextMenuContent className="w-44">
                  <ContextMenuItem
                    onClick={() => {
                      setEditTarget(row.original as CurriculumEditTarget);
                      setCreateOpen(true);
                    }}
                  >
                    <Pencil className="size-3.5" />
                    <span>Edit Curriculum</span>
                  </ContextMenuItem>
                </ContextMenuContent>
              )}
            />
          ) : (
            <div className="flex flex-col gap-4 px-4 lg:px-6 py-4">
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {pageRows.map((curriculum) => (
                  <CurriculumCard
                    key={curriculum.id}
                    curriculum={curriculum}
                    onView={(curriculum) => {
                      setEditTarget(curriculum as CurriculumEditTarget);
                      setCreateOpen(true);
                    }}
                  />
                ))}
              </div>

              <div className="flex items-center justify-between px-1 mt-2">
                <p className="text-sm text-muted-foreground">
                  Showing{" "}
                  <span className="font-medium text-foreground">
                    {startRow}
                  </span>
                  –<span className="font-medium text-foreground">{endRow}</span>{" "}
                  of{" "}
                  <span className="font-medium text-foreground">
                    {totalRows}
                  </span>{" "}
                  curricula
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setPagination((p) => ({
                        ...p,
                        pageIndex: p.pageIndex - 1,
                      }))
                    }
                    disabled={pagination.pageIndex === 0}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setPagination((p) => ({
                        ...p,
                        pageIndex: p.pageIndex + 1,
                      }))
                    }
                    disabled={pagination.pageIndex >= pageCount - 1}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DataTableCard>
      )}

      <CurriculumCreateDialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open) setEditTarget(null);
        }}
        courses={courses}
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
