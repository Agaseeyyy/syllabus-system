"use client";

import { useMemo } from "react";
import { Pencil, UserPlus, GraduationCap, LogIn } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";

import type { AdminCourse } from "@/modules/courses/types/curriculum";
import { normalizeSemesterValue } from "@/modules/courses/lib/schemas";
import { getOrdinalSuffix } from "@/shared/utils/utils";
import { CourseCard } from "./course-card";
import { PaginatedCardGrid } from "./paginated-card-grid";
import { ApproveButton } from "./approve-button";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { SortHeader } from "@/shared/components/data-display/sort-header";
import { StatusBadge } from "@/shared/components/data-display/status-badge";
import { queuePaginationProps } from "@/shared/lib/queue-pagination";
import { CourseContextMenuContent } from "./course-context-menu-content";

/** Columns the courses endpoint accepts in `sort`. */
export type CourseSortField = "courseCode" | "title" | "units";

type Props = {
  /** One page of courses, already filtered and ordered by the server. */
  courses: AdminCourse[];
  total: number;
  page: number;
  pageSize: number;
  sort?: string;
  onSort: (field: CourseSortField) => void;
  pushHref: (overrides: Record<string, string | undefined>) => void;
  onEdit: (course: AdminCourse) => void;
  onAssign?: (course: AdminCourse) => void;
  /** Not-yet-assigned teacher's Join action; opens the self-join confirm. */
  onJoin?: (course: AdminCourse) => void;
  readOnly?: boolean;
  viewMode?: "grid" | "list";
  /** PC/ADMIN viewers get an Approve action on rows still pending review. */
  canApprove?: boolean;
  /** The viewer may rewrite the roster freely (PC / ADMIN); otherwise add-only. */
  canManageRoster?: boolean;
  /** The viewer's user id, used to tell whether they already teach a course. */
  me?: string;
};

export function CourseTable({
  courses,
  total,
  page,
  pageSize,
  sort,
  onSort,
  pushHref,
  onEdit,
  onAssign,
  onJoin,
  readOnly,
  viewMode = "list",
  canApprove,
  canManageRoster = true,
  me,
}: Props) {
  // Column definitions with interactive sorting headers
  const columns = useMemo<ColumnDef<AdminCourse>[]>(() => {
    const cols: ColumnDef<AdminCourse>[] = [
      {
        accessorKey: "courseCode",
        header: () => <SortHeader label="Code" field="courseCode" sort={sort} onSort={onSort} />,
        cell: ({ row }) => (
          <span className="bg-primary/5 text-primary border border-primary/10 rounded px-2 py-0.5 text-xs font-mono font-semibold select-all">
            {row.original.courseCode}
          </span>
        ),
      },
      {
        accessorKey: "title",
        header: () => <SortHeader label="Title" field="title" sort={sort} onSort={onSort} />,
        cell: ({ row }) => (
          <span className="flex items-center gap-2">
            <span className="font-medium text-foreground">{row.original.title}</span>
            {row.original.status === "PENDING" ? (
              <StatusBadge status="Pending Review" />
            ) : null}
          </span>
        ),
      },
      {
        accessorKey: "units",
        header: () => <SortHeader label="Units" field="units" sort={sort} onSort={onSort} />,
        cell: ({ row }) => (
          <span className="font-mono text-muted-foreground">{row.original.units}</span>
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
                  variant="muted"
                >
                  {entry.curriculum?.name ?? entry.curriculumId} ·{" "}
                  {entry.yearLevel.map((lvl) => `${lvl}${getOrdinalSuffix(lvl)} Year`).join("/")} ·{" "}
                  {normalizeSemesterValue(entry.semester)}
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
          const isAssigned =
            !!me && course.curriculum.some((p) => p.instructors?.some((i) => i.id === me));
          const isSelfJoinAction = !canManageRoster && !isAssigned;
          return (
            <div className="flex items-center justify-end gap-1.5">
              {canApprove && course.status === "PENDING" ? (
                <ApproveButton
                  kind="course"
                  id={course.id}
                  label={course.courseCode}
                  display="icon"
                />
              ) : null}
              <Button
                type="button"
                size="bare"
                variant="ghost"
                onClick={() => onEdit(course)}
                className="size-7"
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
                        aria-label="Add course to a curriculum first to assign instructors" className="size-7"
                      >
                        <UserPlus className="size-3.5 text-muted-foreground" />
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="left" sideOffset={6}>
                    Add course to a curriculum first to assign instructors
                  </TooltipContent>
                </Tooltip>
              ) : isSelfJoinAction ? (
                <Button
                  type="button"
                  size="bare"
                  variant="ghost"
                  title="Join"
                  aria-label="Join"
                  onClick={() => onJoin?.(course)}
                  className="size-7"
                >
                  <LogIn className="size-3.5 text-muted-foreground hover:text-foreground" />
                </Button>
              ) : (
                <Button
                  type="button"
                  size="bare"
                  variant="ghost"
                  title={canManageRoster ? "Assign Instructors" : "Add Instructor"}
                  aria-label={canManageRoster ? "Assign Instructors" : "Add Instructor"}
                  onClick={() => onAssign?.(course)}
                  className="size-7"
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
  }, [onEdit, onAssign, onJoin, readOnly, sort, onSort, canApprove, canManageRoster, me]);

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

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const startRow = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endRow = Math.min(page * pageSize, total);
  const paginationLabel = (start: number, end: number, rowCount: number) =>
    `Showing ${start}–${end} of ${rowCount} courses`;

  return (
    <DataTableCard title="Academic Course Catalog">
      {viewMode === "list" ? (
        <DataTable
          columns={columns}
          data={courses}
          emptyLabel="No courses found."
          rowCount={total}
          paginationLabel={paginationLabel}
          {...queuePaginationProps(page, pageSize, pushHref)}
          onRowClick={(row) => {
            if (!readOnly) onEdit(row.original);
          }}
          renderRowContextMenu={(row) => {
            if (readOnly) return null;
            return (
              <CourseContextMenuContent
                course={row.original}
                onEdit={onEdit}
                onAssign={onAssign}
                onJoin={onJoin}
                canManageRoster={canManageRoster}
                me={me}
              />
            );
          }}
        />
      ) : (
        <PaginatedCardGrid
          startRow={startRow}
          endRow={endRow}
          totalRows={total}
          itemLabel="courses"
          pageIndex={page - 1}
          pageCount={pageCount}
          onPageChange={(delta) =>
            pushHref({ page: String(Math.min(pageCount, Math.max(1, page + delta))) })
          }
        >
          {courses.map((course) => (
            <CourseCard
              key={course.id}
              course={course}
              onEdit={onEdit}
              onAssign={onAssign}
              onJoin={onJoin}
              readOnly={readOnly}
              canApprove={canApprove}
              canManageRoster={canManageRoster}
              me={me}
            />
          ))}
        </PaginatedCardGrid>
      )}
    </DataTableCard>
  );
}
