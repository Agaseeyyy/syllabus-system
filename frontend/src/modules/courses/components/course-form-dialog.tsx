"use client";

import { useActionState, useEffect, useMemo, useState } from "react";

import { submitCourseForm } from "@/modules/courses/actions/courses.action";
import type {
  CoursePrerequisiteOption,
  InstructorCourse,
} from "@/modules/courses/types";
import { CourseFormFields } from "@/modules/courses/components/course-form-dialog.fields";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { FormSubmitButton } from "@/shared/components/forms/form-submit-button";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";
import { cn } from "@/shared/lib/utils";
import {
  hoursByType,
  parsePrerequisiteCourseCodes,
} from "@/shared/utils/course-utils";

type CourseFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  /** Instructor courses listed in the prerequisite multi-select (current row excluded when editing). */
  courseOptions: CoursePrerequisiteOption[];
  course?: InstructorCourse;
};

export function CourseFormDialog({
  open,
  onOpenChange,
  mode,
  courseOptions,
  course,
}: CourseFormDialogProps) {
  const [formState, formAction] = useActionState(submitCourseForm, undefined);

  const defaults = useMemo(
    () => hoursByType(course?.classes),
    [course?.classes],
  );

  const [selectedPrerequisiteCodes, setSelectedPrerequisiteCodes] = useState<
    string[]
  >([]);

  const prerequisiteCatalog = useMemo(() => {
    const excludeId = mode === "edit" ? course?.id : undefined;
    return [...courseOptions]
      .filter((row) => row.id !== excludeId)
      .sort((a, b) =>
        a.courseCode.localeCompare(b.courseCode, undefined, {
          sensitivity: "base",
        }),
      );
  }, [courseOptions, mode, course?.id]);

  const prerequisiteMultiOptions = useMemo(
    () =>
      prerequisiteCatalog.map((row) => ({
        id: row.id,
        value: row.courseCode,
        label: `${row.courseCode} — ${row.title}`,
      })),
    [prerequisiteCatalog],
  );

  useEffect(() => {
    if (!open) return;
    const raw = "";
    setSelectedPrerequisiteCodes(
      parsePrerequisiteCourseCodes(raw, prerequisiteCatalog),
    );
  }, [open, mode, course?.id, prerequisiteCatalog]);

  useActionFeedback({
    state: formState,
    successMessage:
      mode === "create"
        ? "Course created successfully!"
        : "Course updated successfully!",
    errorMessage:
      mode === "create"
        ? "Failed to create course!"
        : "Failed to update course!",
    onSuccess: () => onOpenChange(false),
  });

  const editCourseId = course?.id ?? "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn("sm:max-w-lg")}>
        <DialogHeader>
          <DialogTitle>
            {mode === "create" ? "Add a course" : "Edit course"}
          </DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? "Creates a course and assigns it to you."
              : "Update course details, description, prerequisites, and weekly hours."}
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="flex flex-col gap-4">
          {mode === "edit" ? (
            <input type="hidden" name="courseId" value={editCourseId} />
          ) : null}

          <CourseFormFields
            mode={mode}
            course={course}
            prerequisiteCatalog={prerequisiteCatalog}
            prerequisiteMultiOptions={prerequisiteMultiOptions}
            selectedPrerequisiteCodes={selectedPrerequisiteCodes}
            onPrerequisiteChange={setSelectedPrerequisiteCodes}
            defaults={defaults}
            open={open}
            formState={formState}
          />

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <FormSubmitButton
              idleText={mode === "create" ? "Create course" : "Save changes"}
              pendingText={mode === "create" ? "Creating…" : "Saving…"}
            />
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
