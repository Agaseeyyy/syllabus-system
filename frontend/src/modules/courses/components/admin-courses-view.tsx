"use client";

import { useMemo, useState } from "react";
import { Plus, Search, BookOpen, GraduationCap, Users } from "lucide-react";

import { AssignInstructorsDialog } from "@/modules/courses/components/assign-instructors-dialog";
import { CourseTable } from "@/modules/courses/components/course-table";
import { CourseFormDrawer } from "@/modules/courses/components/course-form-drawer";
import { ViewModeToggle } from "@/modules/courses/components/view-mode-toggle";
import { useCourseFilters } from "@/modules/courses/hooks/use-course-filters";
import type { AdminCourse, CurriculumOption, InstructorOption } from "@/modules/courses/types/curriculum";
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

type Props = {
  courses: AdminCourse[];
  curricula: CurriculumOption[];
  instructors: InstructorOption[];
};

export function AdminCoursesView({ courses, curricula, instructors }: Props) {
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<AdminCourse | null>(null);
  const [assignTarget, setAssignTarget] = useState<AdminCourse | null>(null);

  const {
    searchQuery,
    setSearchQuery,
    selectedCurriculum,
    setSelectedCurriculum,
    viewMode,
    setViewMode,
    filteredCourses,
  } = useCourseFilters(courses);

  const sortedCurricula = useMemo(
    () => [...curricula].sort((a, b) => a.name.localeCompare(b.name)),
    [curricula],
  );

  const courseOptions = useMemo(
    () => courses.map(({ id, courseCode, title }) => ({ id, courseCode, title })),
    [courses],
  );

  // Stats Counters
  const stats = useMemo(() => {
    const unassigned = courses.filter((c) => c.curriculum.length === 0).length;
    return {
      totalCourses: courses.length,
      totalCurricula: curricula.length,
      unassigned,
    };
  }, [courses, curricula]);

  return (
    <div className="flex flex-col gap-6">
      {/* Overview Stats Tiles */}
      <div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-3">
        <StatCard
          value={stats.totalCourses}
          label="Total Courses"
          icon={BookOpen}
          cardClassName="bg-card/40 border"
          iconContainerClassName="bg-primary/5 text-primary border border-primary/10"
          iconClassName="text-primary"
        />
        <StatCard
          value={stats.totalCurricula}
          label="Total Curricula"
          icon={GraduationCap}
          cardClassName="bg-card/40 border"
          iconContainerClassName="bg-primary/5 text-primary border border-primary/10"
          iconClassName="text-primary"
        />
        <StatCard
          value={stats.unassigned}
          label="Unassigned Courses"
          icon={Users}
          cardClassName="bg-card/40 border"
          iconContainerClassName="bg-chart-3/5 text-chart-3 border border-chart-3/10"
          iconClassName="text-chart-3"
        />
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
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </InputGroup>
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-full sm:w-64">
            <Select
              value={selectedCurriculum}
              onValueChange={setSelectedCurriculum}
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

      {/* Refactored Course Grid display */}
      <CourseTable
        courses={filteredCourses}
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
