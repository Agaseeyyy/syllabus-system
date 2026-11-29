"use client";

import {
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { Plus, Search, BookOpen, GraduationCap, Users } from "lucide-react";

import { AssignInstructorsDialog } from "@/modules/courses/components/assign-instructors-dialog";
import { CourseTable, type CourseSortField } from "@/modules/courses/components/course-table";
import { CourseFormDrawer } from "@/modules/courses/components/course-form-drawer";
import { ViewModeToggle } from "@/modules/courses/components/view-mode-toggle";
import type {
  AdminCourse,
  ProgramPlanOption,
  InstructorOption,
  CourseSyllabusActions as CourseSyllabusActionLinks,
} from "@/modules/courses/types/program-plan";
import type { CourseOption } from "@/modules/courses/components/program-course-picker";
import type { ElectiveMapping } from "@/modules/courses/data/get-elective-mappings";
import { buildElectiveInfoByCourseId } from "@/modules/courses/utils/elective";
import { authClient } from "@/shared/lib/auth/auth-client";
import { ROLES } from "@/shared/constants/roles";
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

const emptySubscribe = () => () => {};

type Props = {
  courses: AdminCourse[];
  total: number;
  page: number;
  pageSize: number;
  unassignedCount: number;
  programPlans: ProgramPlanOption[];
  courseOptions: CourseOption[];
  instructors: InstructorOption[];
  electiveSlots?: { siasCode: string; label: string }[];
  electiveProgramId?: string;
  electiveMappings?: ElectiveMapping[];
  query: string;
  programPlanFilter: string;
  sort: string;
  mine: boolean;
  showMineFilter: boolean;
  showStats: boolean;
  showProgramFilter: boolean;
  termFilter?: ReactNode;
  toolbarActions?: ReactNode;
  basePath: string;
  syllabusActionsByCourseId?: Record<string, CourseSyllabusActionLinks>;
};

export function AdminCoursesView({
  courses,
  total,
  page,
  pageSize,
  unassignedCount,
  programPlans,
  courseOptions,
  instructors,
  electiveSlots = [],
  electiveProgramId,
  electiveMappings = [],
  query,
  programPlanFilter,
  sort,
  mine,
  showMineFilter,
  showStats,
  showProgramFilter,
  termFilter,
  toolbarActions,
  basePath,
  syllabusActionsByCourseId = {},
}: Props) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<AdminCourse | null>(null);
  const [assignTarget, setAssignTarget] = useState<AdminCourse | null>(null);
  // A display preference, not a query, so it stays out of the URL.
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  // The session is read client-side so no role prop has to be threaded from the
  // shared page wrappers. Better Auth can return a cached session synchronously
  // on the client only, so role-driven actions wait for the post-hydration
  // render; otherwise the server HTML misses the button the client renders.
  // Program Chairs and ADMIN manage course records and instructor rosters;
  // instructors can read the catalog only.
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const { data: session } = authClient.useSession();
  const role = isMounted ? session?.user?.role : undefined;
  const canEdit = role === ROLES.PC || role === ROLES.ADMIN;

  // Search, filters and paging live in the URL; the server refetches per page.
  const pushHref = useCallback(
    (overrides: Record<string, string | undefined>) => {
      router.push(
        buildQueueHref(basePath, {
          q: query || undefined,
          programId: programPlanFilter || undefined,
          sort: sort || undefined,
          mine: mine ? "1" : undefined,
          ...overrides,
        }),
      );
    },
    [router, basePath, query, programPlanFilter, sort, mine],
  );

  const [queryDraft, setQueryDraft] = useDebouncedSearch(query, pushHref);

  const handleSort = (field: CourseSortField) => {
    const current = sort.startsWith(`${field}:`) ? sort.split(":")[1] : undefined;
    pushHref({ sort: `${field}:${current === "asc" ? "desc" : "asc"}`, page: undefined });
  };

  const sortedProgramPlans = useMemo(
    () => [...programPlans].sort((a, b) => a.name.localeCompare(b.name)),
    [programPlans],
  );

  const electiveInfoByCourseId = useMemo(
    () =>
      buildElectiveInfoByCourseId({
        courses,
        mappings: electiveMappings,
      }),
    [courses, electiveMappings],
  );

  return (
    <div className="flex flex-col gap-6">
      {showStats ? (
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
            value={programPlans.length}
            label="Total Course Loads"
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
      ) : null}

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
        <div className="flex flex-wrap items-center gap-2">
          {termFilter}

          {showProgramFilter ? (
            <div className="w-full sm:w-64">
              <Select
                value={programPlanFilter || "all"}
                onValueChange={(value) =>
                  pushHref({
                    programId: value === "all" ? undefined : value,
                    page: undefined,
                  })
                }
              >
                <SelectTrigger className="w-full sm:w-64">
                  <SelectValue placeholder="All Course Loads" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Course Loads</SelectItem>
                  {sortedProgramPlans.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {showMineFilter ? (
            <Button
              type="button"
              variant={mine ? "accent-ghost" : "outline"}
              onClick={() =>
                pushHref({ mine: mine ? undefined : "1", page: undefined })
              }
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

          {canEdit ? (
            <Button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="h-9"
            >
              <Plus className="mr-2 size-4" /> New Course
            </Button>
          ) : null}

          {toolbarActions}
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
        canEdit={canEdit}
        syllabusActionsByCourseId={syllabusActionsByCourseId}
        electiveInfoByCourseId={electiveInfoByCourseId}
      />

      {canEdit ? (
        <>
          <CourseFormDrawer
            mode="create"
            open={createOpen}
            onOpenChange={setCreateOpen}
            programPlans={sortedProgramPlans}
            courses={courseOptions}
            instructors={instructors}
            electiveSlots={electiveSlots}
            electiveProgramId={electiveProgramId}
            electiveMappings={electiveMappings}
          />
          <CourseFormDrawer
            mode="edit"
            open={!!editTarget}
            onOpenChange={(open) => {
              if (!open) setEditTarget(null);
            }}
            course={editTarget ?? undefined}
            programPlans={sortedProgramPlans}
            courses={courseOptions}
            instructors={instructors}
            electiveSlots={electiveSlots}
            electiveProgramId={electiveProgramId}
            electiveMappings={electiveMappings}
          />
        </>
      ) : null}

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
