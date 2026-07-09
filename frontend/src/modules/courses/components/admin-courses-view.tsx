"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";

import { CourseTable } from "@/modules/courses/components/course-table";
import { CurriculumCreateDialog } from "@/modules/courses/components/curriculum-create-dialog";
import { CourseFormDrawer } from "@/modules/courses/components/course-form-drawer";
import type { AdminCourse } from "@/modules/courses/types/curriculum";
import type { CurriculumOption } from "@/modules/courses/types/curriculum";
import { Button } from "@/shared/components/ui/button";

type Props = {
  courses: AdminCourse[];
  curricula: CurriculumOption[];
};

export function AdminCoursesView({ courses, curricula }: Props) {
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<AdminCourse | null>(null);
  const [curriculumDialogOpen, setCurriculumDialogOpen] = useState(false);

  const sortedCurricula = useMemo(
    () => [...curricula].sort((a, b) => a.name.localeCompare(b.name)),
    [curricula],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Courses &amp; Curricula</h1>
          <p className="text-muted-foreground text-sm">
            Manage courses and the curricula they belong to.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setCurriculumDialogOpen(true)}
          >
            <Plus className="mr-2 size-4" /> New Curriculum
          </Button>
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <Plus className="mr-2 size-4" /> New Course
          </Button>
        </div>
      </div>

      <CourseTable courses={courses} onEdit={setEditTarget} />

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
      />
    </div>
  );
}
