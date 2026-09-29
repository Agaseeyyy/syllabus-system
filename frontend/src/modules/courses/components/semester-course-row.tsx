"use client";

import { Trash2, Settings2 } from "lucide-react";
import type { Control } from "react-hook-form";

import { PlacementDetailsFields } from "@/modules/courses/components/placement-details-fields";
import type { CourseOption } from "@/modules/courses/components/curriculum-course-picker";
import type { CurriculumFormValues } from "@/modules/courses/lib/schemas";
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
  control: Control<CurriculumFormValues>;
  courseOptions?: CourseOption[];
  onToggleEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="group flex flex-col gap-1.5 rounded-md px-2.5 py-1.5 bg-muted/35 hover:bg-muted/65 transition-colors">
      <div className="flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="font-mono bg-primary/10 text-primary text-xs font-semibold px-1.5 py-0.5 rounded shrink-0 whitespace-nowrap">
            {courseOpt?.courseCode ?? "Code"}
          </span>
          <span
            className="text-xs font-medium text-foreground truncate block min-w-0"
            title={courseOpt?.title}
          >
            {courseOpt?.title ?? "Select Course..."}
          </span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0 opacity-70 group-hover:opacity-100 transition-opacity">
          <Button
            size="bare"
            type="button"
            variant="quiet"
            onClick={onToggleEdit}
            className="size-6"
            title="Course details (prerequisites/description)"
          >
            <Settings2 className="size-3.5" />
          </Button>
          <Button
            size="bare"
            type="button"
            variant="quiet-destructive"
            onClick={onRemove}
            className="size-6"
          >
            <Trash2 className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* Collapsible Row Details Form */}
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
