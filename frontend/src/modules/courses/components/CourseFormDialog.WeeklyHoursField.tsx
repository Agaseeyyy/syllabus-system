"use client";

import { Field, FieldDescription, FieldLabel } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";

export type CourseFormErrors = Record<string, string[] | undefined> | undefined;

export type CourseFormData = {
  courseCode?: unknown;
  title?: unknown;
  units?: unknown;
  prerequisites?: unknown;
  courseDescription?: unknown;
  programId?: unknown;
  lectureHours?: unknown;
  labHours?: unknown;
  onlineHours?: unknown;
} | undefined;

export type FormState = {
  errors?: CourseFormErrors;
  formData?: CourseFormData;
} | undefined;

export function WeeklyHoursField({
  defaults,
  formState,
  open,
  courseId,
}: {
  defaults: { lecture: string; lab: string; online: string };
  formState: FormState;
  open: boolean;
  courseId?: string;
}) {
  return (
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
            key={`lh-${courseId}-${open}`}
            defaultValue={
              (formState?.formData?.lectureHours as string) || defaults.lecture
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
            key={`lb-${courseId}-${open}`}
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
            key={`lo-${courseId}-${open}`}
            defaultValue={
              (formState?.formData?.onlineHours as string) || defaults.online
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
  );
}
