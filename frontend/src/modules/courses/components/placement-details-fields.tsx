"use client";

import { PlusIcon, Settings2, X } from "lucide-react";
import type { Control, FieldValues, Path } from "react-hook-form";

import type { InstructorOption } from "@/modules/courses/types/curriculum";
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
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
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
export const SEMESTER_OPTIONS = [
  "1st Semester",
  "2nd Semester",
  "Summer",
] as const;

/** Maximum year level accepted by the yearLevel validation. */
export const MAX_YEAR_LEVEL = 6;

type PlacementDetailsFieldsProps<TFieldValues extends FieldValues> = {
  control: Control<TFieldValues>;
  /** react-hook-form path prefix, e.g. "curriculumEntries.0" or "courses.0". */
  namePrefix: string;
  /** Whether the collapsible prerequisites/description section is open. */
  expanded: boolean;
  /** Toggles the collapsible section (drawer variant renders the toggle). */
  onToggle?: () => void;
  /**
   * "drawer" mirrors CourseFormDrawer (year/semester grid plus a collapsible
   * prerequisites/description block). "board" mirrors CurriculumCreateDialog's
   * compact row details (prerequisites/description only, no grid: year and
   * semester are chosen by the board, not per-row inputs).
   */
  variant?: "drawer" | "board";
  instructors?: InstructorOption[];
};

export function PlacementDetailsFields<TFieldValues extends FieldValues>({
  control,
  namePrefix,
  expanded,
  onToggle,
  variant = "drawer",
  instructors,
}: PlacementDetailsFieldsProps<TFieldValues>) {
  const isDrawer = variant === "drawer";

  // Field names are runtime strings (namePrefix is dynamic), so they are cast
  // to Path<TFieldValues>; the call sites only pass valid prefixes.
  const yearLevelName = `${namePrefix}.yearLevel` as Path<TFieldValues>;
  const semesterName = `${namePrefix}.semester` as Path<TFieldValues>;
  const prerequisitesName = `${namePrefix}.prerequisites` as Path<TFieldValues>;
  const courseDescriptionName = `${namePrefix}.courseDescription` as Path<TFieldValues>;

  const grid = (
    <div className="grid grid-cols-2 gap-4">
      <FormField
        control={control}
        name={yearLevelName}
        render={({ field }) => (
          <FormItem>
            <FormLabel className="text-xs font-medium text-muted-foreground">
              Year Levels
            </FormLabel>
            <FormControl>
              <Input
                placeholder="e.g. 1"
                value={(field.value as number[] | undefined)?.join(",") ?? ""}
                onChange={(e) =>
                  field.onChange(
                    e.target.value
                      .split(",")
                      .map((v) => Number(v.trim()))
                      .filter((n) => !Number.isNaN(n)),
                  )
                }
                className="text-xs h-9"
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
            <FormLabel className="text-xs font-medium text-muted-foreground">
              Semester
            </FormLabel>
            <Select onValueChange={field.onChange} value={field.value as string}>
              <FormControl>
                <SelectTrigger className="w-full text-xs h-9">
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

  const prerequisitesField = (
    <FormField
      control={control}
      name={prerequisitesName}
      render={({ field: inputField }) => (
        <FormItem>
          <FormLabel className="text-xs font-medium text-muted-foreground">
            {isDrawer ? "Prerequisites (this curriculum)" : "Prerequisites"}
          </FormLabel>
          <FormControl>
            <Input
              placeholder="e.g. CS 100"
              {...inputField}
              value={(inputField.value as string | null | undefined) ?? ""}
              className={cn("text-xs", isDrawer ? "h-9" : "h-7 px-2")}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );

  const courseDescriptionField = (
    <FormField
      control={control}
      name={courseDescriptionName}
      render={({ field: inputField }) => (
        <FormItem>
          <FormLabel className="text-xs font-medium text-muted-foreground">
            {isDrawer
              ? "Course Description (this curriculum)"
              : "Course Description (Override)"}
          </FormLabel>
          <FormControl>
            <Textarea
              rows={2}
              {...inputField}
              value={(inputField.value as string | null | undefined) ?? ""}
              className={cn(
                "text-xs",
                isDrawer ? "min-h-[60px]" : "min-h-[44px] px-2 py-1",
              )}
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
        {courseDescriptionField}
      </div>
    ) : null;
  }

  const instructorIdsName = `${namePrefix}.instructorIds` as Path<TFieldValues>;

  const instructorsField = isDrawer && instructors && instructors.length > 0 ? (
    <FormField
      control={control}
      name={instructorIdsName}
      render={({ field }) => {
        const currentIds: string[] = Array.isArray(field.value) ? (field.value as string[]) : [];
        return (
          <FormItem className="flex flex-col gap-1.5">
            <FormLabel className="text-xs font-medium text-muted-foreground">
              Co-Instructors
            </FormLabel>
            <div className="flex flex-wrap items-center gap-1.5 min-h-[36px] p-2 border rounded-md bg-background">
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
                      className="hover:text-destructive text-muted-foreground"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                );
              })}
              <Popover>
                <PopoverTrigger asChild>
                  <Button type="button" variant="outline" size="sm" className="h-7 text-xs gap-1">
                    <PlusIcon className="size-3" />
                    Add Co-Instructor
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-56 p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Search faculty..." className="h-8 text-xs" />
                    <CommandList>
                      <CommandEmpty className="p-2 text-xs text-muted-foreground">No instructor found.</CommandEmpty>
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
                              className="text-xs cursor-pointer"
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
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onToggle}
          className="w-fit text-xs text-muted-foreground hover:text-foreground h-8 px-2 rounded-lg gap-1 border border-transparent hover:border-border"
        >
          <Settings2 className="size-3.5" />
          <span>
            {expanded ? "Hide Details" : "Configure Prerequisites & Description"}
          </span>
        </Button>

        {expanded && (
          <div className="flex flex-col gap-3 pt-2 border-t border-border/50 animate-in fade-in duration-200">
            {prerequisitesField}
            {courseDescriptionField}
          </div>
        )}
      </div>
    </>
  );
}
