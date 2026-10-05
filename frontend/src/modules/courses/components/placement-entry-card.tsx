"use client";

import { Trash2 } from "lucide-react";
import type { Control } from "react-hook-form";

import type { InstructorOption } from "@/modules/courses/types/curriculum";
import type { CourseOption } from "@/modules/courses/components/curriculum-course-picker";
import { PlacementDetailsFields } from "@/modules/courses/components/placement-details-fields";
import type { CourseFormValues } from "@/modules/courses/lib/schemas";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { cn } from "@/shared/utils/utils";

const LOCKED_REASON = "You are not assigned to this placement.";

type PlacementEntryCardProps = {
  curriculumName?: string;
  control: Control<CourseFormValues>;
  namePrefix: string;
  instructors?: InstructorOption[];
  courseOptions?: CourseOption[];
  /** The course being edited, so it is not offered as its own prerequisite. */
  excludeCourseId?: string;
  /** Whether the viewer may change this row at all. */
  canWrite?: boolean;
  /** The viewer has an open join/invite request awaiting approval on this row. */
  requestPending?: boolean;
  onRemove: () => void;
};

export function PlacementEntryCard({
  curriculumName,
  control,
  namePrefix,
  instructors,
  courseOptions,
  excludeCourseId,
  canWrite = true,
  requestPending = false,
  onRemove,
}: PlacementEntryCardProps) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border p-4 bg-muted/10">
      <div className="flex items-center justify-between gap-3 border-b border-border/50 pb-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="flex items-center gap-2">
            <span className="text-xs font-bold text-foreground truncate max-w-70">
              {curriculumName ?? "Curriculum"}
            </span>
            {requestPending && (
              <Badge variant="warning" size="xs" className="shrink-0">
                Request pending
              </Badge>
            )}
          </span>
          {!canWrite && (
            <span className="text-xs text-muted-foreground">{LOCKED_REASON}</span>
          )}
        </div>
        {/* A disabled button swallows hover, so the trigger wraps it and the
            button stops taking pointer events while locked. */}
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="inline-flex">
              <Button
                size="bare"
                type="button"
                variant="quiet-destructive"
                onClick={onRemove}
                disabled={!canWrite}
                className={cn("size-7", !canWrite && "pointer-events-none")}
              >
                <Trash2 className="size-4" />
              </Button>
            </span>
          </TooltipTrigger>
          {!canWrite && <TooltipContent side="top">{LOCKED_REASON}</TooltipContent>}
        </Tooltip>
      </div>

      <PlacementDetailsFields
        control={control}
        namePrefix={namePrefix}
        instructors={instructors}
        courseOptions={courseOptions}
        excludeCourseId={excludeCourseId}
        readOnly={!canWrite}
        lockedReason={LOCKED_REASON}
      />
    </div>
  );
}
