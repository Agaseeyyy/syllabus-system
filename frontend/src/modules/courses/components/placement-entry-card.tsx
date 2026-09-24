"use client";

import { Trash2 } from "lucide-react";
import type { Control } from "react-hook-form";

import type { InstructorOption } from "@/modules/courses/types/curriculum";
import { PlacementDetailsFields } from "@/modules/courses/components/placement-details-fields";
import type { CourseFormValues } from "@/modules/courses/lib/schemas";
import { Button } from "@/shared/components/ui/button";

type PlacementEntryCardProps = {
  curriculumName?: string;
  control: Control<CourseFormValues>;
  namePrefix: string;
  instructors?: InstructorOption[];
  onRemove: () => void;
};

export function PlacementEntryCard({
  curriculumName,
  control,
  namePrefix,
  instructors,
  onRemove,
}: PlacementEntryCardProps) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border p-4 bg-muted/10">
      <div className="flex items-center justify-between border-b border-border/50 pb-2">
        <span className="text-xs font-bold text-foreground truncate max-w-[280px]">
          {curriculumName ?? "Curriculum"}
        </span>
        <Button
          type="button"
          variant="ghost"
          onClick={onRemove}
          className="size-7 p-0 rounded-lg text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="size-4" />
        </Button>
      </div>

      <PlacementDetailsFields
        control={control}
        namePrefix={namePrefix}
        instructors={instructors}
      />
    </div>
  );
}
