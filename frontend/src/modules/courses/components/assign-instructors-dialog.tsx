"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";

import {
  assignInstructorsAction,
} from "@/modules/courses/actions/assign-instructors.action";
import type { AdminCourse, InstructorOption } from "@/modules/courses/types/curriculum";
import { getOrdinalSuffix } from "@/shared/utils/utils";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";

type AssignInstructorsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The course to assign instructors for. */
  course: AdminCourse;
  /** All available instructors (from `getInstructors`). */
  instructors: InstructorOption[];
  /** Called after a successful assignment. */
  onSuccess?: () => void;
};

/**
 * Dialog for Dean Staff / Program Chair to assign instructors to a specific
 * course+curriculum.
 */
export function AssignInstructorsDialog({
  open,
  onOpenChange,
  course,
  instructors,
  onSuccess,
}: AssignInstructorsDialogProps) {
  const router = useRouter();
  // Default curriculumId to the first entry when the course has multiple
  const defaultCurriculumId =
    course.curriculum.length > 0
      ? course.curriculum[0].curriculumId
      : "";

  const [assignState, assignAction] = useActionState(
    async (_prev: unknown, formData: FormData) => {
      const curriculumId = String(formData.get("curriculumId") ?? "").trim();
      const instructorIds = formData.getAll("instructorIds") as string[];

      if (!curriculumId || instructorIds.length === 0) {
        return {
          success: false,
          errors: "Please select a curriculum and at least one instructor.",
        };
      }

      return assignInstructorsAction({
        courseId: course.id,
        curriculumId,
        instructorIds,
      });
    },
    undefined,
  );

  useEffect(() => {
    if (!assignState) return;

    if (assignState.success) {
      onOpenChange(false);
      onSuccess?.();
      router.refresh();
    }
  }, [assignState, onOpenChange, onSuccess, router]);

  const hasMultipleCurricula = course.curriculum.length > 1;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            Assign instructors to{" "}
            <span className="font-mono font-normal">{course.courseCode}</span>
          </DialogTitle>
          <DialogDescription>
            {course.title} — {course.units} units
          </DialogDescription>
        </DialogHeader>

        <form action={assignAction} className="flex flex-col gap-4">
          {hasMultipleCurricula ? (
            <fieldset className="flex flex-col gap-2">
              <Label htmlFor="curriculum-select">Curriculum</Label>
              <Select
                name="curriculumId"
                defaultValue={defaultCurriculumId}
              >
                <SelectTrigger id="curriculum-select" className="w-full">
                  <SelectValue placeholder="Select curriculum" />
                </SelectTrigger>
                <SelectContent>
                  {course.curriculum.map((entry) => (
                    <SelectItem key={entry.id} value={entry.curriculumId}>
                      {entry.curriculum?.name ?? entry.curriculumId} ·{" "}
                      {entry.yearLevel.map((lvl) => `${lvl}${getOrdinalSuffix(lvl)} Year`).join("/")} ·{" "}
                      {entry.semester}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </fieldset>
          ) : (
            <input
              type="hidden"
              name="curriculumId"
              value={defaultCurriculumId}
            />
          )}

          {/* Instructor checklist */}
          <fieldset className="flex flex-col gap-2">
            <Label>Instructors</Label>
            <div className="max-h-56 overflow-y-auto rounded-md border p-2">
              {instructors.length === 0 ? (
                <p className="text-muted-foreground py-4 text-center text-sm">
                  No instructors found.
                </p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {instructors.map((instructor) => (
                    <label
                      key={instructor.id}
                      className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50"
                    >
                      <Checkbox
                        name="instructorIds"
                        value={instructor.id}
                      />
                      <div className="flex flex-col">
                        <span className="font-medium">{instructor.name}</span>
                        <span className="text-muted-foreground text-xs">
                          {instructor.email}
                        </span>
                      </div>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </fieldset>

          {/* Action feedback */}
          {assignState?.success === false && assignState.errors ? (
            <p className="text-destructive text-xs">{assignState.errors}</p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={instructors.length === 0}>
              Assign
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}