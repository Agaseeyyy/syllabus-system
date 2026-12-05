"use client";

import { useMemo } from "react";
import { Pencil, UserPlus, GraduationCap } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";

import type {
  AdminCourse,
  CourseSyllabusActions as CourseSyllabusActionLinks,
} from "@/modules/courses/types/program-plan";
import type { ElectiveCourseInfo } from "@/modules/courses/utils/elective";
import { getElectiveAssignBlockedReason } from "@/modules/courses/utils/elective";
import { getSyllabusLockReason } from "@/modules/courses/utils/syllabus-lock";
import { normalizeSemesterValue } from "@/modules/courses/lib/schemas";
import { getOrdinalSuffix } from "@/shared/utils/utils";
import { CourseCard } from "./course-card";
import { PaginatedCardGrid } from "./paginated-card-grid";
import { ElectiveBadge, ElectiveLoadStatus } from "./course-elective-badges";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { SortHeader } from "@/shared/components/data-display/sort-header";
import { queuePaginationProps } from "@/shared/lib/queue-pagination";
import { CourseContextMenuContent } from "./course-context-menu-content";
import { CourseSyllabusActions } from "./course-syllabus-actions";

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
  readOnly?: boolean;
  viewMode?: "grid" | "list";
  /** The viewer may manage course records and instructor assignments. */
  canEdit?: boolean;
  syllabusActionsByCourseId?: Record<string, CourseSyllabusActionLinks>;
  electiveInfoByCourseId?: Map<string, ElectiveCourseInfo>;
};

const EMPTY_ELECTIVE_INFO = new Map<string, ElectiveCourseInfo>();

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
  readOnly,
  viewMode = "list",
  canEdit = true,
  syllabusActionsByCourseId = {},
  electiveInfoByCourseId = EMPTY_ELECTIVE_INFO,
}: Props) {
  // Column definitions with interactive sorting headers
  const columns = useMemo<ColumnDef<AdminCourse>[]>(() => {
    const cols: ColumnDef<AdminCourse>[] = [
      {
        accessorKey: "courseCode",
        header: () => <SortHeader label="Code" field="courseCode" sort={sort} onSort={onSort} />,
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-1.5">
            <span className="bg-primary/5 text-primary border border-primary/10 rounded px-2 py-0.5 text-xs font-mono font-semibold select-all">
              {row.original.courseCode}
            </span>
            {electiveInfoByCourseId.has(row.original.id) ? (
              <ElectiveBadge />
            ) : null}
          </span>
        ),
      },
      {
        accessorKey: "title",
        header: () => <SortHeader label="Title" field="title" sort={sort} onSort={onSort} />,
        cell: ({ row }) => (
          <span className="font-medium text-foreground">{row.original.title}</span>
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
        id: "programPlanMapping",
        header: "Current Load",
        cell: ({ row }) => {
          const electiveInfo = electiveInfoByCourseId.get(row.original.id);
          return (
            <div className="flex flex-wrap gap-1">
              {row.original.programCourses.length === 0 &&
              (!electiveInfo || electiveInfo.isMappedTarget) ? (
                <span className="text-xs text-muted-foreground/60 italic">Not placed</span>
              ) : (
                row.original.programCourses.map((entry) => (
                  <Badge
                    key={entry.id}
                    variant="muted"
                  >
                    {entry.programId} ·{" "}
                    {entry.yearLevel.map((lvl) => `${lvl}${getOrdinalSuffix(lvl)} Year`).join("/")} ·{" "}
                    {normalizeSemesterValue(entry.semester)}
                  </Badge>
                ))
              )}
              <ElectiveLoadStatus info={electiveInfo} />
            </div>
          );
        },
      },
    ];

    if (!readOnly && (canEdit || Object.keys(syllabusActionsByCourseId).length > 0)) {
      cols.push({
        id: "actions",
        header: () => <div className="text-right">Actions</div>,
        cell: ({ row }) => {
          const course = row.original;
          const syllabusActions = syllabusActionsByCourseId[course.id];
          const electiveInfo = electiveInfoByCourseId.get(course.id);
          const lockReason = getSyllabusLockReason(course.syllabusLock);
          const assignBlockedReason =
            getElectiveAssignBlockedReason(electiveInfo) ??
            "Add course to a program first to assign instructors";
          return (
            <div className="flex items-center justify-end gap-1.5">
              {canEdit ? (
                <>
                  {lockReason ? (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="inline-flex">
                          <Button
                            type="button"
                            size="bare"
                            variant="ghost"
                            disabled
                            className="size-7"
                            aria-label={lockReason}
                          >
                            <Pencil className="size-3.5 text-muted-foreground" />
                          </Button>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="left" sideOffset={6}>
                        {lockReason}
                      </TooltipContent>
                    </Tooltip>
                  ) : (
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
                  )}
                  {course.programCourses.length === 0 ? (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="inline-flex">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled
                            aria-label={assignBlockedReason}
                            className="size-7"
                          >
                            <UserPlus className="size-3.5 text-muted-foreground" />
                          </Button>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent side="left" sideOffset={6}>
                        {assignBlockedReason}
                      </TooltipContent>
                    </Tooltip>
                  ) : (
                    <Button
                      type="button"
                      size="bare"
                      variant="ghost"
                      title="Assign Instructors"
                      aria-label="Assign Instructors"
                      onClick={() => onAssign?.(course)}
                      className="size-7"
                    >
                      <UserPlus className="size-3.5 text-muted-foreground hover:text-foreground" />
                    </Button>
                  )}
                </>
              ) : (
                <CourseSyllabusActions actions={syllabusActions} compact />
              )}
            </div>
          );
        },
      });
    }

    return cols;
  }, [onEdit, onAssign, readOnly, canEdit, sort, onSort, syllabusActionsByCourseId, electiveInfoByCourseId]);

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
            if (!readOnly && canEdit && !row.original.syllabusLock) {
              onEdit(row.original);
            }
          }}
          renderRowContextMenu={(row) => {
            if (readOnly || !canEdit) return null;
            return (
              <CourseContextMenuContent
                course={row.original}
                onEdit={onEdit}
                onAssign={onAssign}
                canEdit={canEdit}
                electiveInfo={electiveInfoByCourseId.get(row.original.id)}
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
              readOnly={readOnly}
              canEdit={canEdit}
              syllabusActions={syllabusActionsByCourseId[course.id]}
              electiveInfo={electiveInfoByCourseId.get(course.id)}
            />
          ))}
        </PaginatedCardGrid>
      )}
    </DataTableCard>
  );
}
