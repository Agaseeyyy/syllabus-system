"use client";

import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Textarea } from "@/shared/components/ui/textarea";
import MultiSelect from "@/shared/components/ui/multi-select";
import type {
  CoursePrerequisiteOption,
  InstructorCourse,
  ProgramOption,
} from "@/modules/courses/types";
import { WeeklyHoursField, type FormState } from "@/modules/courses/components/course-form-dialog.weekly-hours-field";

export type CourseFormFieldsProps = {
  mode: "create" | "edit";
  course?: InstructorCourse;
  programs: ProgramOption[];
  prerequisiteCatalog: CoursePrerequisiteOption[];
  prerequisiteMultiOptions: { id: string; value: string; label: string }[];
  selectedPrerequisiteCodes: string[];
  onPrerequisiteChange: (value: string[]) => void;
  programId: string;
  onProgramChange: (value: string) => void;
  defaults: { lecture: string; lab: string; online: string };
  open: boolean;
  formState: FormState;
};

export function CourseFormFields({
  mode,
  course,
  programs,
  prerequisiteCatalog,
  prerequisiteMultiOptions,
  selectedPrerequisiteCodes,
  onPrerequisiteChange,
  programId,
  onProgramChange,
  defaults,
  open,
  formState,
}: CourseFormFieldsProps) {
  return (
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
              (mode === "edit" ? (course?.courseDescription ?? "") : "") ||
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
                onChange={onPrerequisiteChange}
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
          <Select value={programId} onValueChange={onProgramChange} required>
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

      <WeeklyHoursField
        defaults={defaults}
        formState={formState}
        open={open}
        courseId={course?.id}
      />
    </FieldGroup>
  );
}
