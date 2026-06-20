"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { AlertCircleIcon } from "lucide-react";

import { submitCourseForm } from "@/actions/courses.action";
import type {
  CoursePrerequisiteOption,
  InstructorCourse,
  ProgramOption,
} from "../types";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { FormSubmitButton } from "@/components/form-submit-button";
import { useActionFeedback } from "@/hooks/use-action-feedback";
import MultiSelect from "@/components/ui/multi-select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  hoursByType,
  parsePrerequisiteCourseCodes,
} from "@/utils/courses.utils";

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

          <FieldGroup>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <Field>
                <FieldLabel>Course code</FieldLabel>
                <Input
                  name="courseCode"
                  key={`cc-${course?.id}-${open}`}
                  defaultValue={
                    (formState?.formData?.courseCode as string) ||
                    (mode === "edit" ? course?.courseCode : "") ||
                    ""
                  }
                  aria-invalid={!!formState?.errors?.courseCode}
                  autoComplete="off"
                />
                {formState?.errors?.courseCode ? (
                  <FieldDescription className="text-destructive">
                    {formState.errors.courseCode.join(", ")}
                  </FieldDescription>
                ) : null}
              </Field>

              <Field>
                <FieldLabel>Title</FieldLabel>
                <Input
                  name="title"
                  key={`ct-${course?.id}-${open}`}
                  defaultValue={
                    (formState?.formData?.title as string) ||
                    (mode === "edit" ? course?.title : "") ||
                    ""
                  }
                  aria-invalid={!!formState?.errors?.title}
                  autoComplete="off"
                />
                {formState?.errors?.title ? (
                  <FieldDescription className="text-destructive">
                    {formState.errors.title.join(", ")}
                  </FieldDescription>
                ) : null}
              </Field>

              <Field className="sm:col-span-2">
                <FieldLabel>Course description</FieldLabel>
                <FieldDescription>
                  Optional. Used for catalogs, syllabus context, and AI-assisted
                  features (max 1000 characters).
                </FieldDescription>
                <Textarea
                  name="courseDescription"
                  rows={4}
                  key={`cd-${course?.id}-${open}`}
                  defaultValue={
                    (formState?.formData?.courseDescription as string) ||
                    (mode === "edit"
                      ? (course?.courseDescription ?? "")
                      : "") ||
                    ""
                  }
                  aria-invalid={!!formState?.errors?.courseDescription}
                  className="min-h-24 resize-y"
                />
                {formState?.errors?.courseDescription ? (
                  <FieldDescription className="text-destructive">
                    {formState.errors.courseDescription.join(", ")}
                  </FieldDescription>
                ) : null}
              </Field>

              <Field className="sm:col-span-2">
                <FieldLabel>Prerequisites</FieldLabel>
                {prerequisiteCatalog.length === 0 ? (
                  <p className="text-muted-foreground text-sm">
                    No other courses yet. Create another course first to pick
                    prerequisites.
                  </p>
                ) : (
                  <>
                    <input
                      type="hidden"
                      name="prerequisites"
                      value={selectedPrerequisiteCodes.join(", ")}
                    />
                    <MultiSelect
                      options={prerequisiteMultiOptions}
                      value={selectedPrerequisiteCodes}
                      onChange={setSelectedPrerequisiteCodes}
                      placeholder="Select prerequisite courses…"
                      aria-invalid={!!formState?.errors?.prerequisites}
                    />
                  </>
                )}
                {formState?.errors?.prerequisites ? (
                  <FieldDescription className="text-destructive">
                    {formState.errors.prerequisites.join(", ")}
                  </FieldDescription>
                ) : null}
              </Field>

              <Field>
                <FieldLabel>Units</FieldLabel>
                <Input
                  name="units"
                  type="number"
                  min={1}
                  step={1}
                  key={`cu-${course?.id}-${open}`}
                  defaultValue={
                    (formState?.formData?.units as string) ||
                    (mode === "edit" ? String(course?.units ?? "") : "") ||
                    3
                  }
                  aria-invalid={!!formState?.errors?.units}
                />
                {formState?.errors?.units ? (
                  <FieldDescription className="text-destructive">
                    {formState.errors.units.join(", ")}
                  </FieldDescription>
                ) : null}
              </Field>

              <Field>
                <FieldLabel>Program ID</FieldLabel>
                <input type="hidden" name="programId" value={programId} />
                <Select value={programId} onValueChange={setProgramId} required>
                  <SelectTrigger aria-invalid={!!formState?.errors?.programId}>
                    <SelectValue placeholder="Select program ID" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {programs.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.id}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                {formState?.errors?.programId ? (
                  <FieldDescription className="text-destructive">
                    {formState?.errors.programId.join(", ")}
                  </FieldDescription>
                ) : null}
              </Field>
            </div>

            <Field>
              <FieldLabel>Weekly hours by component</FieldLabel>
              <FieldDescription>
                At least one type must have hours greater than zero.
              </FieldDescription>
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                <Field className="min-w-[140px] flex-1">
                  <FieldLabel className="text-xs">Lecture</FieldLabel>
                  <Input
                    name="lectureHours"
                    type="number"
                    min={0}
                    max={2}
                    step={1}
                    key={`lh-${course?.id}-${open}`}
                    defaultValue={
                      (formState?.formData?.lectureHours as string) ||
                      defaults.lecture
                    }
                  />
                </Field>
                <Field className="min-w-[140px] flex-1">
                  <FieldLabel className="text-xs">Laboratory</FieldLabel>
                  <Input
                    name="labHours"
                    type="number"
                    min={0}
                    max={3}
                    step={1}
                    key={`lb-${course?.id}-${open}`}
                    defaultValue={
                      (formState?.formData?.labHours as string) || defaults.lab
                    }
                  />
                </Field>
                <Field className="min-w-[140px] flex-1">
                  <FieldLabel className="text-xs">Online</FieldLabel>
                  <Input
                    name="onlineHours"
                    type="number"
                    min={0}
                    max={2}
                    step={1}
                    key={`lo-${course?.id}-${open}`}
                    defaultValue={
                      (formState?.formData?.onlineHours as string) ||
                      defaults.online
                    }
                  />
                </Field>
              </div>
              {formState?.errors?.classes ? (
                <FieldDescription className="text-destructive">
                  {formState?.errors.classes.join(", ")}
                </FieldDescription>
              ) : null}
            </Field>
          </FieldGroup>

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
