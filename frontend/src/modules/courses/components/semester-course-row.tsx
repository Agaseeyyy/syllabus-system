"use client";

import { Settings2, Trash2 } from "lucide-react";
import type { Control } from "react-hook-form";

import { PlacementDetailsFields } from "@/modules/courses/components/placement-details-fields";
import type { CourseOption } from "@/modules/courses/components/program-course-picker";
import type { ProgramPlanFormValues } from "@/modules/courses/lib/schemas";
import { Button } from "@/shared/components/ui/button";

export function SemesterCourseRow({
  courseOpt,
  index,
  isEditing,
  control,
  courseOptions,
  onToggleEdit,
  onRemove,
}: {
  courseOpt: CourseOption | undefined;
  index: number;
  isEditing: boolean;
  control: Control<ProgramPlanFormValues>;
  courseOptions?: CourseOption[];
  onToggleEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 font-mono text-sm">
            {courseOpt?.courseCode ?? "Code"}
          </span>
          <span
            className="truncate text-sm text-muted-foreground"
            title={courseOpt?.title}
          >
            {courseOpt?.title ?? "Select Course..."}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onToggleEdit}
            title="Course details"
          >
            <Settings2 />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onRemove}
            aria-label="Remove course"
          >
            <Trash2 />
          </Button>
        </div>
      </div>

      <PlacementDetailsFields
        control={control}
        namePrefix={`courses.${index}`}
        expanded={isEditing}
        variant="board"
        courseOptions={courseOptions}
        excludeCourseId={courseOpt?.id}
      />
    </div>
  );
}
