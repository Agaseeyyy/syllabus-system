"use client";

import { useMemo, useState } from "react";
import { Plus, Search, BookOpen, GraduationCap, Users, LayoutGrid, List } from "lucide-react";

import { AssignInstructorsDialog } from "@/modules/courses/components/assign-instructors-dialog";
import { CourseTable } from "@/modules/courses/components/course-table";
import { CurriculumCreateDialog } from "@/modules/courses/components/curriculum-create-dialog";
import { CourseFormDrawer } from "@/modules/courses/components/course-form-drawer";
import type { AdminCourse, CurriculumOption, InstructorOption } from "@/modules/courses/types/curriculum";
import type { ProgramOption } from "@/modules/courses/types";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Card, CardContent } from "@/shared/components/ui/card";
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
  programs: ProgramOption[];
};

export function AdminCoursesView({ courses, curricula, instructors, programs }: Props) {
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<AdminCourse | null>(null);
  const [curriculumDialogOpen, setCurriculumDialogOpen] = useState(false);
  const [assignTarget, setAssignTarget] = useState<AdminCourse | null>(null);

  const [viewMode, setViewMode] = useState<"grid" | "list">("list");

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCurriculum, setSelectedCurriculum] = useState("all");

  const sortedCurricula = useMemo(
    () => [...curricula].sort((a, b) => a.name.localeCompare(b.name)),
    [curricula],
  );

  // Filtered Courses
  const filteredCourses = useMemo(() => {
    return courses.filter((course) => {
      const matchesSearch =
        course.courseCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
        course.title.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesCurriculum =
        selectedCurriculum === "all" ||
        course.curriculum.some((c) => c.curriculumId === selectedCurriculum);

      return matchesSearch && matchesCurriculum;
    });
  }, [courses, searchQuery, selectedCurriculum]);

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
      {/* Title Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Courses &amp; Curricula</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Manage academic course records, curriculum mappings, and instructor assignments.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Button
            type="button"
            variant="outline"
            onClick={() => setCurriculumDialogOpen(true)}
            className="w-full sm:w-auto shadow-sm"
          >
            <Plus className="mr-2 size-4" /> New Curriculum
          </Button>
          <Button type="button" onClick={() => setCreateOpen(true)} className="w-full sm:w-auto shadow-sm">
            <Plus className="mr-2 size-4" /> New Course
          </Button>
        </div>
      </div>

      {/* Overview Stats Bento Tiles */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="bg-card/40 border shadow-sm">
          <CardContent className="p-4 flex items-center gap-4">
            <div className="rounded-xl bg-primary/5 text-primary size-10 flex items-center justify-center border border-primary/10">
              <BookOpen className="size-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">Total Courses</p>
              <h4 className="text-2xl font-bold tracking-tight text-foreground mt-0.5">{stats.totalCourses}</h4>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card/40 border shadow-sm">
          <CardContent className="p-4 flex items-center gap-4">
            <div className="rounded-xl bg-primary/5 text-primary size-10 flex items-center justify-center border border-primary/10">
              <GraduationCap className="size-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">Total Curricula</p>
              <h4 className="text-2xl font-bold tracking-tight text-foreground mt-0.5">{stats.totalCurricula}</h4>
            </div>
          </CardContent>
        </Card>
        <Card className="bg-card/40 border shadow-sm">
          <CardContent className="p-4 flex items-center gap-4">
            <div className="rounded-xl bg-amber-500/5 text-amber-600 size-10 flex items-center justify-center border border-amber-500/10">
              <Users className="size-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">Unassigned Courses</p>
              <h4 className="text-2xl font-bold tracking-tight text-foreground mt-0.5">{stats.unassigned}</h4>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search by code or title..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 bg-card/25"
          />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-full sm:w-64">
            <Select
              value={selectedCurriculum}
              onValueChange={setSelectedCurriculum}
            >
              <SelectTrigger className="w-full sm:w-64 bg-card/25">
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
      />
      <CourseFormDrawer
        mode="edit"
        open={!!editTarget}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null);
        }}
        course={editTarget ?? undefined}
        curricula={sortedCurricula}
      />
      <CurriculumCreateDialog
        open={curriculumDialogOpen}
        onOpenChange={setCurriculumDialogOpen}
        courses={courses}
        programs={programs}
      />

      {assignTarget ? (
        <AssignInstructorsDialog
          open={!!assignTarget}
          onOpenChange={(open) => {
            if (!open) setAssignTarget(null);
          }}
          course={assignTarget}
          instructors={instructors}
          onSuccess={() => window.location.reload()}
        />
      ) : null}
    </div>
  );
}
