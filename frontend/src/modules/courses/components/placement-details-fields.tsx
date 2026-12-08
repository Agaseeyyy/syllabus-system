"use client";

import { PlusIcon, X } from "lucide-react";
import type { ReactNode } from "react";
import { useWatch, type Control, FieldValues, Path } from "react-hook-form";

import type { InstructorOption } from "@/modules/courses/types/program-plan";
import type { CourseOption } from "@/modules/courses/components/program-course-picker";
import MultiSelect, { type MultiSelectOption } from "@/shared/components/ui/multi-select";
import { Button } from "@/shared/components/ui/button";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/shared/components/ui/form";
import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Textarea } from "@/shared/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/shared/components/ui/command";
import { cn } from "@/shared/utils/utils";

/** Canonical semester values rendered by the semester Select. */
const SEMESTER_OPTIONS = ["1st Semester", "2nd Semester", "Summer"] as const;

type PlacementDetailsFieldsProps<TFieldValues extends FieldValues> = {
  control: Control<TFieldValues>;
  /** react-hook-form path prefix, e.g. "programEntries.0" or "courses.0". */
  namePrefix: string;
  /** Board variant only: whether the collapsible prerequisites/description block is open. */
  expanded?: boolean;
  /**
   * "drawer" mirrors CourseFormDrawer (year/semester grid plus always-visible
   * prerequisites/description). "board" mirrors ProgramPlanEditDialog's
   * compact row details (prerequisites/description only, no grid: year and
   * semester are chosen by the board, not per-row inputs).
   */
  variant?: "drawer" | "board";
  instructors?: InstructorOption[];
  /** Existing courses offered in the prerequisite/co-requisite pickers. */
  courseOptions?: CourseOption[];
  /** Course id of the placement's own course, excluded from the picker. */
  excludeCourseId?: string;
  /** The viewer may not change this row at all. */
  readOnly?: boolean;
  /** Why the row is locked, shown when hovering a locked field's label. */
  lockedReason?: string;
};

/**
 * A field label that explains itself when its control is locked. The tooltip
 * rides on the label rather than the control because a disabled input swallows
 * hover events, so it could never open one itself.
 */
function FieldLabel({
  locked,
  lockedReason,
  children,
}: {
  locked: boolean;
  lockedReason: string;
  children: ReactNode;
}) {
  const label = (
    <FormLabel className={locked ? "cursor-help underline decoration-dotted underline-offset-4" : undefined}>
      {children}
    </FormLabel>
  );
  if (!locked) return label;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{label}</TooltipTrigger>
      <TooltipContent side="top">{lockedReason}</TooltipContent>
    </Tooltip>
  );
}

export function PlacementDetailsFields<TFieldValues extends FieldValues>({
  control,
  namePrefix,
  expanded,
  variant = "drawer",
  instructors,
  courseOptions,
  excludeCourseId,
  readOnly = false,
  lockedReason = "You are not assigned to this placement.",
}: PlacementDetailsFieldsProps<TFieldValues>) {
  const isDrawer = variant === "drawer";

  // Field names are runtime strings (namePrefix is dynamic), so they are cast
  // to Path<TFieldValues>; the call sites only pass valid prefixes.
  const yearLevelName = `${namePrefix}.yearLevel` as Path<TFieldValues>;
  const semesterName = `${namePrefix}.semester` as Path<TFieldValues>;
  const prerequisitesName = `${namePrefix}.prerequisites` as Path<TFieldValues>;
  const corequisitesName = `${namePrefix}.corequisites` as Path<TFieldValues>;
  const courseDescriptionName = `${namePrefix}.courseDescription` as Path<TFieldValues>;

  const watchedPrerequisites = useWatch({ control, name: prerequisitesName });
  const watchedCorequisites = useWatch({ control, name: corequisitesName });
  const normalizeCode = (code: string) => code.trim().toUpperCase();
  const selectedCodes = (value: unknown): string[] =>
    Array.isArray(value)
      ? value.filter((code): code is string => typeof code === "string")
      : [];

  const baseCodeListOptions: MultiSelectOption[] = (courseOptions ?? [])
    .filter((c) => c.id !== excludeCourseId)
    .map((c) => ({ id: c.id, value: c.courseCode, label: `${c.courseCode} - ${c.title}` }));

  const codeListOptionsFor = (oppositeCodes: string[], oppositeLabel: string) => {
    const blocked = new Set(oppositeCodes.map(normalizeCode));
    return baseCodeListOptions.map((option) =>
      blocked.has(normalizeCode(option.value))
        ? {
            ...option,
            disabled: true,
            disabledReason: `Already selected as a ${oppositeLabel}. A course cannot be both a prerequisite and a co-requisite.`,
          }
        : option,
    );
  };

  const renderCodeListField = (
    name: Path<TFieldValues>,
    label: string,
    placeholder: string,
    options: MultiSelectOption[],
  ) => (
    <FormField
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FormItem>
          <FieldLabel locked={readOnly} lockedReason={lockedReason}>
            {label}
          </FieldLabel>
          <FormControl>
            <MultiSelect
              options={options}
              value={Array.isArray(field.value) ? (field.value as string[]) : []}
              onChange={field.onChange}
              placeholder={placeholder}
              disabled={readOnly}
              className={cn(isDrawer ? "min-h-9" : "text-xs [&_svg]:size-3")}
              aria-invalid={!!fieldState.error}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );

  const grid = (
    <div className="grid grid-cols-2 gap-4">
      <FormField
        control={control}
        name={yearLevelName}
        render={({ field }) => (
          <FormItem>
            <FieldLabel locked={readOnly} lockedReason={lockedReason}>
              Year Levels
            </FieldLabel>
            <FormControl>
              <Input
                placeholder="e.g. 1"
                value={(field.value as number[] | undefined)?.join(",") ?? ""}
                disabled={readOnly}
                onChange={(e) =>
                  field.onChange(
                    e.target.value
                      .split(",")
                      .map((v) => Number(v.trim()))
                      .filter((n) => !Number.isNaN(n)),
                  )
                }
                className="h-9"
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={control}
        name={semesterName}
        render={({ field }) => (
          <FormItem>
            <FieldLabel locked={readOnly} lockedReason={lockedReason}>
              Semester
            </FieldLabel>
            <Select
              onValueChange={field.onChange}
              value={field.value as string}
              disabled={readOnly}
            >
              <FormControl>
                <SelectTrigger className="w-full h-9">
                  <SelectValue placeholder="Select semester" />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                {SEMESTER_OPTIONS.map((semester) => (
                  <SelectItem key={semester} value={semester}>
                    {semester}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  );

  const prerequisitesField = renderCodeListField(
    prerequisitesName,
    isDrawer ? "Prerequisites (this programPlan)" : "Prerequisites",
    "Select prerequisite courses",
    codeListOptionsFor(selectedCodes(watchedCorequisites), "co-requisite"),
  );

  const corequisitesField = renderCodeListField(
    corequisitesName,
    isDrawer ? "Co-requisites (this programPlan)" : "Co-requisites",
    "Select co-requisite courses",
    codeListOptionsFor(selectedCodes(watchedPrerequisites), "prerequisite"),
  );

  const courseDescriptionField = (
    <FormField
      control={control}
      name={courseDescriptionName}
      render={({ field: inputField }) => (
        <FormItem>
          <FieldLabel locked={readOnly} lockedReason={lockedReason}>
            {isDrawer ? "Course Description (this programPlan)" : "Course Description (Override)"}
          </FieldLabel>
          <FormControl>
            <Textarea
              rows={2}
              {...inputField}
              disabled={readOnly}
              value={(inputField.value as string | null | undefined) ?? ""}
              className={cn(isDrawer ? "[field-sizing:fixed]! min-h-15" : "min-h-11")}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );

  if (!isDrawer) {
    return expanded ? (
      <div className="mt-2 pt-2 border-t border-border/50 flex flex-col gap-2.5 animate-in fade-in duration-200">
        {prerequisitesField}
        {corequisitesField}
        {courseDescriptionField}
      </div>
    ) : null;
  }

  const instructorIdsName = `${namePrefix}.instructorIds` as Path<TFieldValues>;

  const instructorsField =
    isDrawer && instructors && instructors.length > 0 ? (
      <FormField
        control={control}
        name={instructorIdsName}
        render={({ field }) => {
          const currentIds: string[] = Array.isArray(field.value) ? (field.value as string[]) : [];
          return (
            <FormItem>
              <div className="flex flex-col gap-1.5">
                <FieldLabel locked={readOnly} lockedReason={lockedReason}>
                  Co-Instructors
                </FieldLabel>
                <div className="flex flex-wrap items-center gap-1.5 min-h-9 p-2 border rounded-md bg-background">
                  {currentIds.map((id) => {
                    const inst = instructors.find((i) => i.id === id);
                    if (!inst) return null;
                    return (
                      <span
                        key={id}
                        className="inline-flex items-center gap-1 rounded bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground"
                      >
                        {inst.name}
                        <button
                          type="button"
                          onClick={() => field.onChange(currentIds.filter((x) => x !== id))}
                          disabled={readOnly}
                          className="hover:text-destructive text-muted-foreground"
                        >
                          <X className="size-3" />
                        </button>
                      </span>
                    );
                  })}
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button type="button" variant="outline" size="sm" disabled={readOnly}>
                        <PlusIcon className="size-3" />
                        Add Co-Instructor
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-56" align="start">
                      <Command>
                        <CommandInput placeholder="Search faculty..." className="h-8" />
                        <CommandList>
                          <CommandEmpty>
                            No instructor found.
                          </CommandEmpty>
                          <CommandGroup>
                            {instructors
                              .filter((inst) => !currentIds.includes(inst.id))
                              .map((inst) => (
                                <CommandItem
                                  key={inst.id}
                                  value={inst.name}
                                  onSelect={() => {
                                    field.onChange([...currentIds, inst.id]);
                                  }}
                                  className="cursor-pointer"
                                >
                                  {inst.name}
                                </CommandItem>
                              ))}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>
                <FormMessage />
              </div>
            </FormItem>
          );
        }}
      />
    ) : null;

  return (
    <>
      {grid}
      {instructorsField && <div className="mt-2">{instructorsField}</div>}
      <div className="flex flex-col gap-3 mt-1">
        {prerequisitesField}
        {corequisitesField}
        {courseDescriptionField}
      </div>
    </>
  );
}
