"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search, BookOpen, GraduationCap, Users } from "lucide-react";

import { AssignInstructorsDialog } from "@/modules/courses/components/assign-instructors-dialog";
import { CourseTable, type CourseSortField } from "@/modules/courses/components/course-table";
import { CourseFormDrawer } from "@/modules/courses/components/course-form-drawer";
import { ViewModeToggle } from "@/modules/courses/components/view-mode-toggle";
import type {
  AdminCourse,
  CurriculumOption,
  InstructorOption,
} from "@/modules/courses/types/curriculum";
import type { CourseOption } from "@/modules/courses/components/curriculum-course-picker";
import { StatCard } from "@/shared/components/data-display/stat-card";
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
import { buildQueueHref } from "@/shared/lib/queue-href";
import { useDebouncedSearch } from "@/shared/hooks/use-debounced-search";

type Props = {
  courses: AdminCourse[];
  total: number;
  page: number;
  pageSize: number;
  unassignedCount: number;
  curricula: CurriculumOption[];
  courseOptions: CourseOption[];
  instructors: InstructorOption[];
  query: string;
  curriculumFilter: string;
  sort: string;
  mine: boolean;
  defaultMine: boolean;
  basePath: string;
};

/**
 * The URL only records a difference from the role default, so an instructor who
 * accepts the default leaves the param out and keeps the link short.
 */
function mineParam(value: boolean, roleDefault: boolean): string | undefined {
  if (value === roleDefault) return undefined;
  return value ? "1" : "0";
}

export function AdminCoursesView({
  courses,
  total,
  page,
  pageSize,
  unassignedCount,
  curricula,
  courseOptions,
  instructors,
  query,
  curriculumFilter,
  sort,
  mine,
  defaultMine,
  basePath,
}: Props) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<AdminCourse | null>(null);
  const [assignTarget, setAssignTarget] = useState<AdminCourse | null>(null);
  // A display preference, not a query, so it stays out of the URL.
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");

  // Search, filters and paging live in the URL; the server refetches per page.
  const pushHref = useCallback(
    (overrides: Record<string, string | undefined>) => {
      router.push(
        buildQueueHref(basePath, {
          q: query || undefined,
          curriculumId: curriculumFilter || undefined,
          sort: sort || undefined,
          mine: mineParam(mine, defaultMine),
          ...overrides,
        }),
      );
    },
    [router, basePath, query, curriculumFilter, sort, mine, defaultMine],
  );

  const [queryDraft, setQueryDraft] = useDebouncedSearch(query, pushHref);

  const handleSort = (field: CourseSortField) => {
    const current = sort.startsWith(`${field}:`) ? sort.split(":")[1] : undefined;
    pushHref({ sort: `${field}:${current === "asc" ? "desc" : "asc"}`, page: undefined });
  };

  const sortedCurricula = useMemo(
    () => [...curricula].sort((a, b) => a.name.localeCompare(b.name)),
    [curricula],
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Overview Stats Tiles. Unassigned is always zero under My courses, so it is hidden there. */}
      <div
        className={
          mine
            ? "grid grid-cols-1 gap-4 @xl/main:grid-cols-2"
            : "grid grid-cols-1 gap-4 @xl/main:grid-cols-3"
        }
      >
        <StatCard
          value={total}
          label="Total Courses"
          icon={BookOpen}
          cardClassName="bg-card/40 border"
          iconContainerClassName="bg-primary/5 text-primary border border-primary/10"
          iconClassName="text-primary"
        />
        <StatCard
          value={curricula.length}
          label="Total Curricula"
          icon={GraduationCap}
          cardClassName="bg-card/40 border"
          iconContainerClassName="bg-primary/5 text-primary border border-primary/10"
          iconClassName="text-primary"
        />
        {mine ? null : (
          <StatCard
            value={unassignedCount}
            label="Unassigned Courses"
            icon={Users}
            cardClassName="bg-card/40 border"
            iconContainerClassName="bg-chart-3/5 text-chart-3 border border-chart-3/10"
            iconClassName="text-chart-3"
          />
        )}
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <InputGroup className="flex-1">
          <InputGroupAddon>
            <InputGroupText>
              <Search />
            </InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            placeholder="Search by code or title..."
            value={queryDraft}
            onChange={(e) => setQueryDraft(e.target.value)}
          />
        </InputGroup>
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-full sm:w-64">
            <Select
              value={curriculumFilter || "all"}
              onValueChange={(value) =>
                pushHref({
                  curriculumId: value === "all" ? undefined : value,
                  page: undefined,
                })
              }
            >
              <SelectTrigger className="w-full sm:w-64">
                <SelectValue placeholder="All Curricula" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Curricula</SelectItem>
                {sortedCurricula.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {defaultMine ? (
            <Button
              type="button"
              variant={mine ? "accent-ghost" : "outline"}
              onClick={() => pushHref({ mine: mineParam(!mine, defaultMine), page: undefined })}
              className="h-9"
              title="Show only courses you are assigned to"
            >
              <Users className="mr-2 size-4" /> My courses
            </Button>
          ) : null}

          <ViewModeToggle
            viewMode={viewMode}
            onViewModeChange={setViewMode}
          />

          <Button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="h-9"
          >
            <Plus className="mr-2 size-4" /> New Course
          </Button>
        </div>
      </div>

      <CourseTable
        courses={courses}
        total={total}
        page={page}
        pageSize={pageSize}
        sort={sort}
        onSort={handleSort}
        pushHref={pushHref}
        onEdit={setEditTarget}
        onAssign={setAssignTarget}
        viewMode={viewMode}
      />

      <CourseFormDrawer
        mode="create"
        open={createOpen}
        onOpenChange={setCreateOpen}
        curricula={sortedCurricula}
        courses={courseOptions}
      />
      <CourseFormDrawer
        mode="edit"
        open={!!editTarget}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
        course={editTarget ?? undefined}
        curricula={sortedCurricula}
        courses={courseOptions}
      />

      {assignTarget ? (
        <AssignInstructorsDialog
          open={!!assignTarget}
          onOpenChange={(open) => {
            if (!open) setAssignTarget(null);
          }}
          course={assignTarget}
          instructors={instructors}
        />
      ) : null}
    </div>
  );
}
