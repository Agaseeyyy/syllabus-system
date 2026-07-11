"use client";

import { useMemo, useState } from "react";
import { Pencil, UserPlus, GraduationCap, Layers, Eye } from "lucide-react";
import {
  useReactTable,
  getCoreRowModel,
  getPaginationRowModel,
  flexRender,
  type ColumnDef,
} from "@tanstack/react-table";

import type { AdminCourse } from "@/modules/courses/types/curriculum";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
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
import { CourseCodeBadge } from "@/shared/components/data-display/status-badge";
import { Separator } from "@/shared/components/ui/separator";
import { cardItem } from "@/shared/lib/animations";
import { cn } from "@/shared/lib/utils";

type Props = {
  courses: AdminCourse[];
  onEdit: (course: AdminCourse) => void;
  onAssign?: (course: AdminCourse) => void;
  readOnly?: boolean;
  viewMode?: "grid" | "list";
};

export function CourseTable({ courses, onEdit, onAssign, readOnly, viewMode = "list" }: Props) {
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 9 });

  // Column definitions for TanStack Table reuse
  const columns = useMemo<ColumnDef<AdminCourse>[]>(() => {
    const cols: ColumnDef<AdminCourse>[] = [
      {
        accessorKey: "courseCode",
        header: "Code",
        cell: ({ row }) => (
          <span className="bg-primary/5 text-primary border border-primary/10 rounded px-2 py-0.5 text-xs font-mono font-semibold select-all">
            {row.original.courseCode}
          </span>
        ),
      },
      {
        accessorKey: "title",
        header: "Title",
        cell: ({ row }) => (
          <span className="font-medium text-foreground">
            {row.original.title}
          </span>
        ),
      },
      {
        accessorKey: "units",
        header: "Units",
        cell: ({ row }) => (
          <span className="font-mono text-muted-foreground">
            {row.original.units}
          </span>
        ),
      },
      {
        id: "curriculumMapping",
        header: "Curricula Mapping",
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            {row.original.curriculum.length === 0 ? (
              <span className="text-xs text-muted-foreground/60 italic">Unmapped</span>
            ) : (
              row.original.curriculum.map((entry) => (
                <Badge
                  key={entry.id}
                  variant="secondary"
                  className="text-[10px] font-medium py-0 px-2 bg-muted/40 hover:bg-muted border border-border/50 select-none whitespace-nowrap"
                >
                  {entry.curriculum?.name ?? entry.curriculumId} · Y{entry.yearLevel.join("/")} · {entry.semester}
                </Badge>
              ))
            )}
          </div>
        ),
      },
    ];

    if (!readOnly) {
      cols.push({
        id: "actions",
        header: () => <div className="text-right">Actions</div>,
        cell: ({ row }) => {
          const course = row.original;
          return (
            <div className="flex items-center justify-end gap-1.5 opacity-80 group-hover/row:opacity-100 transition-opacity">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => onEdit(course)}
                className="size-7 p-0 rounded-md hover:bg-muted"
                title="Edit Course"
              >
                <Pencil className="size-3.5 text-muted-foreground hover:text-foreground" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={course.curriculum.length === 0}
                title={course.curriculum.length === 0 ? "No curricula mapped" : "Assign Instructors"}
                onClick={() => onAssign?.(course)}
                className="size-7 p-0 rounded-md hover:bg-muted"
              >
                <UserPlus className="size-3.5 text-muted-foreground hover:text-foreground" />
              </Button>
            </div>
          );
        },
      });
    }

    return cols;
  }, [onEdit, onAssign, readOnly]);

  // Unified TanStack Table hook to manage sorting/pagination state
  const table = useReactTable({
    data: courses,
    columns,
    state: {
      pagination,
    },
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });

  if (courses.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-16 text-center bg-card/10 text-muted-foreground">
        <GraduationCap className="size-8 text-muted-foreground/65" />
        <p className="text-sm font-medium text-foreground">No courses found</p>
        <p className="text-xs max-w-xs">Try adjusting your filters or create a new course to get started.</p>
      </div>
    );
  }

  const pageRows = table.getRowModel().rows;
  const totalRows = courses.length;
  const startRow = totalRows === 0 ? 0 : pagination.pageIndex * pagination.pageSize + 1;
  const endRow = Math.min((pagination.pageIndex + 1) * pagination.pageSize, totalRows);

  return (
    <DataTableCard title="Academic Course Catalog" className="p-0">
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
          /* Graphical Grid Cards Layout adapted from modules/repository/components/repository-card.tsx */
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {pageRows.map((row) => {
              const course = row.original;
              return (
                <InteractiveCard
                  key={course.id}
                  variants={cardItem}
                  hoverY={-3}
                  hoverScale={1.02}
                  hoverBoxShadow="0 8px 24px rgba(0,0,0,0.08)"
                >
                  <Card className="h-full border-t-8 border-t-chart-1 flex flex-col justify-between">
                    <CardHeader className="gap-3">
                      <CardDescription>
                        <CourseCodeBadge code={course.courseCode} color="chart-1" />
                      </CardDescription>

                      <CardTitle className="text-base font-semibold truncate cursor-help" title={course.title}>
                        {course.title}
                      </CardTitle>

                      <CardDescription className="text-xs">
                        {course.units} {course.units === 1 ? "Unit" : "Units"}
                      </CardDescription>
                    </CardHeader>

                    {/* Mappings inside Card Body */}
                    <CardContent className="px-6 py-4 flex flex-col gap-2 border-t border-border/40 bg-muted/5 flex-1 justify-center min-h-[90px]">
                      <p className="text-[9px] font-mono uppercase tracking-wider text-muted-foreground font-semibold">
                        Mapped Curricula ({course.curriculum.length})
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {course.curriculum.length === 0 ? (
                          <span className="text-muted-foreground text-xs italic">Unmapped</span>
                        ) : (
                          course.curriculum.slice(0, 3).map((entry) => (
                            <Badge
                              key={entry.id}
                              variant="secondary"
                              className="text-[9px] font-medium py-0 px-1.5 bg-muted/40 border border-border/50 select-none whitespace-nowrap"
                            >
                              {entry.curriculum?.name ?? "Curriculum"}
                            </Badge>
                          ))
                        )}
                        {course.curriculum.length > 3 && (
                          <Badge variant="outline" className="text-[9px] font-mono py-0 px-1.5 border-dashed">
                            +{course.curriculum.length - 3} more
                          </Badge>
                        )}
                      </div>
                    </CardContent>

                    <Separator />

                    {/* Actions Card Footer */}
                    {!readOnly && (
                      <CardFooter className="gap-2 p-4 bg-muted/15 border-0">
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-1 hover:bg-muted/50 gap-1.5 text-muted-foreground hover:text-foreground h-9 px-3 rounded-lg border border-border"
                          onClick={() => onEdit(course)}
                        >
                          <Pencil className="size-3.5" />
                          <span className="text-xs font-semibold">Edit</span>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={course.curriculum.length === 0}
                          className="flex-1 hover:bg-muted/50 gap-1.5 text-muted-foreground hover:text-foreground h-9 px-3 rounded-lg border border-border"
                          onClick={() => onAssign?.(course)}
                        >
                          <UserPlus className="size-3.5" />
                          <span className="text-xs font-semibold">Assign</span>
                        </Button>
                      </CardFooter>
                    )}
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
            <span className="font-medium text-foreground">{totalRows}</span> courses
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
  );
}
