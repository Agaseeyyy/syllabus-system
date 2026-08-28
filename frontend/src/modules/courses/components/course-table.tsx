"use client";

import { useMemo, useState } from "react";
import { Pencil, UserPlus, GraduationCap } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";

import type { AdminCourse } from "@/modules/courses/types/curriculum";
import { normalizeSemesterValue } from "@/modules/courses/lib/schemas";
import { getOrdinalSuffix } from "@/shared/utils/utils";
import { CourseCard } from "./course-card";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { SortableHeader } from "@/shared/components/data-display/sortable-header";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/shared/components/ui/context-menu";

type Props = {
  courses: AdminCourse[];
  onEdit: (course: AdminCourse) => void;
  onAssign?: (course: AdminCourse) => void;
  readOnly?: boolean;
  viewMode?: "grid" | "list";
};

const PAGE_SIZE = 9;

export function CourseTable({
  courses,
  onEdit,
  onAssign,
  readOnly,
  viewMode = "list",
}: Props) {
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  });

  // Column definitions with interactive sorting headers
  const columns = useMemo<ColumnDef<AdminCourse>[]>(() => {
    const cols: ColumnDef<AdminCourse>[] = [
      {
        accessorKey: "courseCode",
        header: ({ column }) => (
          <SortableHeader column={column}>Code</SortableHeader>
        ),
        cell: ({ row }) => (
          <span className="bg-primary/5 text-primary border border-primary/10 rounded px-2 py-0.5 text-xs font-mono font-semibold select-all">
            {row.original.courseCode}
          </span>
        ),
      },
      {
        accessorKey: "title",
        header: ({ column }) => (
          <SortableHeader column={column}>Title</SortableHeader>
        ),
        cell: ({ row }) => (
          <span className="font-medium text-foreground">
            {row.original.title}
          </span>
        ),
      },
      {
        accessorKey: "units",
        header: ({ column }) => (
          <SortableHeader column={column}>Units</SortableHeader>
        ),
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
              <span className="text-xs text-muted-foreground/60 italic">
                Unmapped
              </span>
            ) : (
              row.original.curriculum.map((entry) => (
                <Badge
                  key={entry.id}
                  variant="secondary"
                  className="text-xs font-medium py-0 px-2 bg-muted/40 hover:bg-muted border border-border/50 select-none whitespace-nowrap"
                >
                  {entry.curriculum?.name ?? entry.curriculumId} ·{" "}
                  {entry.yearLevel
                    .map((lvl) => `${lvl}${getOrdinalSuffix(lvl)} Year`)
                    .join("/")}{" "}
                  · {normalizeSemesterValue(entry.semester)}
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
            <div className="flex items-center justify-end gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => onEdit(course)}
                className="size-7 p-0 rounded-md hover:bg-muted"
                title="Edit Course"
                aria-label="Edit Course"
              >
                <Pencil className="size-3.5 text-muted-foreground hover:text-foreground" />
              </Button>
              {course.curriculum.length === 0 ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="inline-flex">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled
                        aria-label="Add course to a curriculum first to assign instructors"
                        className="size-7 p-0 rounded-md opacity-50"
                      >
                        <UserPlus className="size-3.5 text-muted-foreground" />
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="left" sideOffset={6}>
                    Add course to a curriculum first to assign instructors
                  </TooltipContent>
                </Tooltip>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  title="Assign Instructors"
                  aria-label="Assign Instructors"
                  onClick={() => onAssign?.(course)}
                  className="size-7 p-0 rounded-md hover:bg-muted"
                >
                  <UserPlus className="size-3.5 text-muted-foreground hover:text-foreground" />
                </Button>
              )}
            </div>
          );
        },
      });
    }

    return cols;
  }, [onEdit, onAssign, readOnly]);

  if (courses.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-16 text-center bg-card/10 text-muted-foreground">
        <GraduationCap className="size-8 text-muted-foreground/65" />
        <p className="text-sm font-medium text-foreground">No courses found</p>
        <p className="text-xs max-w-xs">
          Try adjusting your filters or create a new course to get started.
        </p>
      </div>
    );
  }

  const totalRows = courses.length;
  const pageCount = Math.max(1, Math.ceil(totalRows / pagination.pageSize));
  const startRow = pagination.pageIndex * pagination.pageSize + 1;
  const endRow = Math.min(
    (pagination.pageIndex + 1) * pagination.pageSize,
    totalRows,
  );
  const pageRows = courses.slice(startRow - 1, endRow);
  const paginationLabel = (start: number, end: number, total: number) =>
    `Showing ${start}–${end} of ${total} courses`;

  return (
    <DataTableCard title="Academic Course Catalog" className="p-0">
      {viewMode === "list" ? (
        <DataTable
          columns={columns}
          data={courses}
          emptyLabel="No courses found."
          pageSize={PAGE_SIZE}
          pagination={pagination}
          onPaginationChange={setPagination}
          paginationLabel={paginationLabel}
          onRowClick={(row) => {
            if (!readOnly) onEdit(row.original);
          }}
          renderRowContextMenu={(row) => {
            if (readOnly) return null;
            const course = row.original;
            return (
              <ContextMenuContent className="w-48">
                <ContextMenuItem onClick={() => onEdit(course)}>
                  <Pencil className="size-3.5" />
                  <span>Edit Course</span>
                </ContextMenuItem>
                {onAssign && (
                  course.curriculum.length > 0 ? (
                    <ContextMenuItem onClick={() => onAssign(course)}>
                      <UserPlus className="size-3.5" />
                      <span>Assign Instructors</span>
                    </ContextMenuItem>
                  ) : (
                    <ContextMenuItem
                      disabled
                      title="Add course to a curriculum first to assign instructors"
                      className="opacity-50"
                    >
                      <UserPlus className="size-3.5" />
                      <span>Assign Instructors</span>
                    </ContextMenuItem>
                  )
                )}
              </ContextMenuContent>
            );
          }}
        />
      ) : (
        <div className="flex flex-col gap-4 px-4 lg:px-6 py-4">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {pageRows.map((course) => (
              <CourseCard
                key={course.id}
                course={course}
                onEdit={onEdit}
                onAssign={onAssign}
                readOnly={readOnly}
              />
            ))}
          </div>

          <div className="flex items-center justify-between px-1 mt-2">
            <p className="text-sm text-muted-foreground">
              Showing{" "}
              <span className="font-medium text-foreground">{startRow}</span>–
              <span className="font-medium text-foreground">{endRow}</span> of{" "}
              <span className="font-medium text-foreground">{totalRows}</span>{" "}
              courses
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
  );
}
