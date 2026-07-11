"use client";

import { useMemo, useState } from "react";
import { GraduationCap, PlusIcon, BookOpen, LayoutGrid, List, Eye, Search, ArrowUpDown } from "lucide-react";
import {
  useReactTable,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";

import { CurriculumCreateDialog } from "@/modules/courses/components/curriculum-create-dialog";
import type { AdminCourse, CurriculumOption } from "@/modules/courses/types/curriculum";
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
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/shared/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { InteractiveCard } from "@/shared/components/feedback/interactive-card";
import { Separator } from "@/shared/components/ui/separator";
import { cardItem } from "@/shared/lib/animations";
import { cn } from "@/shared/lib/utils";

interface AdminCurriculaViewProps {
  courses: AdminCourse[];
  curricula: CurriculumOption[];
  programs: ProgramOption[];
}

export function AdminCurriculaView({ courses, curricula, programs }: AdminCurriculaViewProps) {
  const [createOpen, setCreateOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 9 });
  const [sorting, setSorting] = useState<SortingState>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedProgram, setSelectedProgram] = useState("all");

  // Filtering local state logic
  const filteredCurricula = useMemo(() => {
    return curricula.filter((c) => {
      const matchesSearch = c.name.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesProgram = selectedProgram === "all" || c.programId === selectedProgram;
      return matchesSearch && matchesProgram;
    });
  }, [curricula, searchQuery, selectedProgram]);

  // Column definitions with interactive sorting headers
  const columns = useMemo<ColumnDef<CurriculumOption>[]>(() => [
    {
      accessorKey: "name",
      header: ({ column }) => (
        <Button
          variant="ghost"
          onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          className="hover:bg-muted/50 -ml-3 text-xs font-semibold uppercase tracking-wider h-8 text-muted-foreground hover:text-foreground"
        >
          Curriculum Name
          <ArrowUpDown className="ml-1.5 size-3" />
        </Button>
      ),
      cell: ({ row }) => (
        <span className="font-semibold text-foreground group-hover/row:text-primary transition-colors">
          {row.original.name}
        </span>
      ),
    },
    {
      id: "program",
      header: ({ column }) => (
        <Button
          variant="ghost"
          onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          className="hover:bg-muted/50 -ml-3 text-xs font-semibold uppercase tracking-wider h-8 text-muted-foreground hover:text-foreground"
        >
          Program
          <ArrowUpDown className="ml-1.5 size-3" />
        </Button>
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
        <Button
          variant="ghost"
          onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          className="hover:bg-muted/50 -ml-3 text-xs font-semibold uppercase tracking-wider h-8 text-muted-foreground hover:text-foreground"
        >
          Courses Mapped
          <ArrowUpDown className="ml-1.5 size-3" />
        </Button>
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
          <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-muted-foreground bg-muted/50 px-2 py-0.5 rounded border border-border/50">
            ACTIVE
          </span>
        </div>
      ),
    },
  ], []);

  // Unified TanStack Table hook to manage pagination/sorting state
  const table = useReactTable({
    data: filteredCurricula,
    columns,
    state: {
      pagination,
      sorting,
    },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const pageRows = table.getRowModel().rows;
  const totalRows = filteredCurricula.length;
  const startRow = totalRows === 0 ? 0 : pagination.pageIndex * pagination.pageSize + 1;
  const endRow = Math.min((pagination.pageIndex + 1) * pagination.pageSize, totalRows);

  const sortedPrograms = useMemo(() => {
    return [...programs].sort((a, b) => a.name.localeCompare(b.name));
  }, [programs]);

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

          <Button onClick={() => setCreateOpen(true)} className="shadow-sm h-9">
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
            <p className="text-sm font-semibold text-foreground">No curricula found</p>
            <p className="text-xs text-muted-foreground mt-1">
              Try adjusting your filters or create a new curriculum to get started.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setCreateOpen(true)} className="mt-2">
            Create a curriculum
          </Button>
        </div>
      ) : (
        <DataTableCard title="Curriculum Records" className="p-0">
          <div className="flex flex-col gap-4 px-4 lg:px-6 py-4">
            {viewMode === "list" ? (
              /* Reusable Shared Table Layout */
              <div className="overflow-hidden rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    {table.getHeaderGroups().map((headerGroup) => (
                      <TableRow key={headerGroup.id} className="bg-card hover:bg-card border-border">
                        {headerGroup.headers.map((header) => (
                          <TableHead
                            key={header.id}
                            className="text-xs font-semibold tracking-wider text-muted-foreground py-3 uppercase"
                          >
                            {header.isPlaceholder
                              ? null
                              : flexRender(header.column.columnDef.header, header.getContext())}
                          </TableHead>
                        ))}
                      </TableRow>
                    ))}
                  </TableHeader>
                  <TableBody>
                    {pageRows.map((row) => (
                      <TableRow key={row.id} className="hover:bg-muted/15 transition-colors group/row">
                        {row.getVisibleCells().map((cell) => (
                          <TableCell key={cell.id} className="py-3">
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              /* Graphical Grid Cards Layout (using paginated TanStack rows) adapted from modules/repository */
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {pageRows.map((row) => {
                  const curriculum = row.original;
                  const courseCount = curriculum._count?.courses ?? 0;

                  return (
                    <InteractiveCard
                      key={curriculum.id}
                      variants={cardItem}
                      hoverY={-3}
                      hoverScale={1.02}
                      hoverBoxShadow="0 8px 24px rgba(0,0,0,0.08)"
                    >
                      <Card className="h-fit border-t-4 border-t-chart-2 flex flex-col justify-between">
                        <CardHeader className="p-4 pb-2 gap-2">
                          <CardDescription className="flex items-center justify-between gap-2">
                            <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-muted-foreground bg-muted/50 px-2 py-0.5 rounded border border-border/50">
                              ACTIVE
                            </span>
                            <span className="text-[10px] font-mono text-muted-foreground">
                              Program Curriculum
                            </span>
                          </CardDescription>

                          <CardTitle className="text-base font-semibold truncate cursor-help" title={curriculum.name}>
                            {curriculum.name}
                          </CardTitle>

                          {curriculum.program ? (
                            <CardDescription className="text-xs truncate">
                              Program: {curriculum.program.name}
                            </CardDescription>
                          ) : null}
                        </CardHeader>

                        {/* Metrics Inside Card Body */}
                        <CardContent className="px-4 py-3 flex flex-col gap-1.5 border-t border-border/40 bg-muted/5">
                          <p className="text-[9px] font-mono uppercase tracking-wider text-muted-foreground font-semibold">
                            Associated Mappings
                          </p>
                          <div className="flex items-baseline gap-2">
                            <span className="text-3xl font-bold tracking-tight text-foreground font-sans">
                              {courseCount}
                            </span>
                            <span className="text-xs text-muted-foreground font-medium">
                              {courseCount === 1 ? "course mapped" : "courses mapped"}
                            </span>
                          </div>
                        </CardContent>

                        <Separator />

                        <CardFooter className="gap-2 p-3 bg-muted/15 border-0">
                          <Button
                            variant="outline"
                            size="sm"
                            className="flex-1 hover:bg-muted/50 gap-1.5 text-muted-foreground hover:text-foreground h-8 px-3 rounded-lg border border-border"
                            onClick={() => {
                              // Action (e.g. view details or trigger a programmatic detail view)
                            }}
                          >
                            <Eye className="size-3.5" />
                            <span className="text-xs font-semibold">View</span>
                          </Button>
                        </CardFooter>
                      </Card>
                    </InteractiveCard>
                  );
                })}
              </div>
            )}

            {/* Unified Pagination Controls */}
            <div className="flex items-center justify-between px-1 mt-2">
              <p className="text-sm text-muted-foreground">
                Showing <span className="font-medium text-foreground">{startRow}</span>–
                <span className="font-medium text-foreground">{endRow}</span> of{" "}
                <span className="font-medium text-foreground">{totalRows}</span> curricula
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => table.previousPage()}
                  disabled={!table.getCanPreviousPage()}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => table.nextPage()}
                  disabled={!table.getCanNextPage()}
                >
                  Next
                </Button>
              </div>
            </div>
          </div>
        </DataTableCard>
      )}

      <CurriculumCreateDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        courses={courses}
        programs={programs}
      />
    </div>
  );
}
