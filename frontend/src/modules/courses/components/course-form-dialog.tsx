"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { AlertCircleIcon } from "lucide-react";

import { submitCourseForm } from "@/modules/courses/actions/courses.action";
import type {
  CoursePrerequisiteOption,
  InstructorCourse,
  ProgramOption,
} from "@/modules/courses/types";
import { CourseFormFields } from "@/modules/courses/components/course-form-dialog.fields";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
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
  programs: ProgramOption[];
  /** Instructor courses listed in the prerequisite multi-select (current row excluded when editing). */
  courseOptions: CoursePrerequisiteOption[];
  course?: InstructorCourse;
};

export function CourseFormDialog({
  open,
  onOpenChange,
  mode,
  programs,
  courseOptions,
  course,
}: CourseFormDialogProps) {
  const [formState, formAction] = useActionState(submitCourseForm, undefined);

  const defaults = useMemo(
    () => hoursByType(course?.classes),
    [course?.classes],
  );

  const defaultProgramId =
    mode === "edit"
      ? (course?.programs[0]?.id ?? programs[0]?.id ?? "")
      : (programs[0]?.id ?? "");

  const [programId, setProgramId] = useState(defaultProgramId);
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
    setProgramId(defaultProgramId);
  }, [open, defaultProgramId]);

  useEffect(() => {
    if (!open) return;
    const raw = mode === "edit" ? (course?.prerequisites ?? "") : "";
    setSelectedPrerequisiteCodes(
      parsePrerequisiteCourseCodes(raw, prerequisiteCatalog),
    );
  }, [open, mode, course?.id, course?.prerequisites, prerequisiteCatalog]);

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

  if (programs.length === 0) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className={cn("sm:max-w-md")}>
          <DialogHeader>
            <DialogTitle>
              {mode === "create" ? "Add a course" : "Edit course"}
            </DialogTitle>
            <DialogDescription>
              Programs are required before you can save a course.
            </DialogDescription>
          </DialogHeader>
          <Alert>
            <AlertCircleIcon />
            <AlertTitle>No programs available</AlertTitle>
            <AlertDescription>
              There are no programs in the system yet. Courses must be linked to
              at least one program.
            </AlertDescription>
          </Alert>
          <DialogFooter showCloseButton>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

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
              : "Update course details, description, program link, prerequisites, and weekly hours."}
          </DialogDescription>
        </DialogHeader>

        <form action={formAction} className="flex flex-col gap-4">
          {mode === "edit" ? (
            <input type="hidden" name="courseId" value={editCourseId} />
          ) : null}

          <CourseFormFields
            mode={mode}
            course={course}
            programs={programs}
            prerequisiteCatalog={prerequisiteCatalog}
            prerequisiteMultiOptions={prerequisiteMultiOptions}
            selectedPrerequisiteCodes={selectedPrerequisiteCodes}
            onPrerequisiteChange={setSelectedPrerequisiteCodes}
            programId={programId}
            onProgramChange={setProgramId}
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
