"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm } from "react-hook-form";
import type { Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, Trash2, Settings2, Check } from "lucide-react";

import {
  createCurriculum,
} from "@/modules/courses/actions/create-curriculum.action";
import {
  updateCurriculum,
} from "@/modules/courses/actions/update-curriculum.action";
import { PlacementDetailsFields } from "@/modules/courses/components/placement-details-fields";
import {
  curriculumSchema,
  normalizeSemesterValue,
  type CurriculumFormValues,
} from "@/modules/courses/lib/schemas";
import type { CurriculumEditTarget } from "@/modules/courses/types/curriculum";
import type { ProgramOption } from "@/modules/courses/types";
import { getOrdinalSuffix } from "@/shared/utils/utils";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/shared/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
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
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { cn } from "@/shared/utils/utils";

type CourseOption = {
  id: string;
  courseCode: string;
  title: string;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courses?: CourseOption[];
  programs?: ProgramOption[];
  curriculumToEdit?: CurriculumEditTarget | null;
  onSuccess?: () => void;
};

export function CurriculumCreateDialog({
  open,
  onOpenChange,
  courses = [],
  programs = [],
  curriculumToEdit,
  onSuccess,
}: Props) {
  const router = useRouter();
  const isEditMode = !!curriculumToEdit;
  const form = useForm<CurriculumFormValues>({
    resolver: zodResolver(curriculumSchema) as Resolver<CurriculumFormValues>,
    defaultValues: { name: "", programId: programs[0]?.id ?? "", courses: [] },
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Navigation states for visual semester board
  const [activeYearTab, setActiveYearTab] = useState<number>(1);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

  const { control, reset, watch } = form;

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (curriculumToEdit?.id) {
      reset({
        name: curriculumToEdit.name,
        programId: curriculumToEdit.programId,
        courses: curriculumToEdit.entries.map((c) => ({
          courseId: c.courseId,
          yearLevel: Array.isArray(c.yearLevel)
            ? c.yearLevel
            : [c.yearLevel],
          semester: normalizeSemesterValue(c.semester),
          courseDescription: c.courseDescription ?? null,
          prerequisites: c.prerequisites ?? null,
        })),
      });
    } else {
      reset({ name: "", programId: programs[0]?.id ?? "", courses: [] });
    }
  }, [open, curriculumToEdit, reset, programs]);
  const { fields, append, remove } = useFieldArray({
    control,
    name: "courses",
  });

  const watchedCourses = watch("courses") || [];

  const handleAddCourse = (year: number, semester: string, courseId: string) => {
    if (!courseId) return;
    append({
      courseId,
      yearLevel: [year],
      semester,
      courseDescription: "",
      prerequisites: "",
    });
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    setSubmitting(true);
    const result = isEditMode && curriculumToEdit
      ? await updateCurriculum(curriculumToEdit.id, {
          name: values.name,
          programId: values.programId,
          courses: values.courses,
        })
      : await createCurriculum({
          name: values.name,
          programId: values.programId,
          courses: values.courses,
        });
    setSubmitting(false);
    if (result.success) {
      if (!isEditMode) {
        reset({ name: "", programId: programs[0]?.id ?? "", courses: [] });
      }
      setEditingIndex(null);
      onSuccess?.();
      onOpenChange(false);
      router.refresh();
    } else {
      setError(result.errors ?? null);
    }
  });

  // Helper to filter fields by year and semester
  const getSemesterCourses = (year: number, semester: string) => {
    return fields
      .map((field, index) => ({ field, index }))
      .filter(
        ({ field }) =>
          field.yearLevel.includes(year) && field.semester === semester
      );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] sm:w-full sm:max-w-5xl lg:max-w-6xl h-[92vh] max-h-[92vh] md:h-[88vh] md:max-h-[850px] flex flex-col p-0 gap-0 overflow-hidden">
        <Form {...form}>
          <form onSubmit={onSubmit} className="flex flex-col h-full min-h-0 w-full overflow-hidden">
            {/* Modal Header */}
            <div className="p-4 sm:p-6 pb-3 sm:pb-4 border-b shrink-0 bg-background">
              <DialogHeader>
                <DialogTitle>{isEditMode ? "Edit Curriculum" : "New Curriculum Planner"}</DialogTitle>
                <DialogDescription className="text-xs sm:text-sm">
                  {isEditMode
                    ? "Update the curriculum details, courses, and mappings."
                    : "Configure the year and semester layout for the new curriculum program."}
                </DialogDescription>
              </DialogHeader>
            </div>

            {/* Scrollable Form Content via ScrollArea */}
            <ScrollArea className="flex-1 min-h-0 w-full">
              <div className="p-4 sm:p-6 flex flex-col gap-4 w-full min-w-0">
                {/* Top Config: Curriculum Name + Program */}
                <div className="shrink-0 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 w-full min-w-0">
                  <FormField
                    control={control}
                    name="name"
                    render={({ field }) => (
                      <FormItem className="min-w-0">
                        <FormLabel>Curriculum Program Title</FormLabel>
                        <FormControl>
                          <Input placeholder="e.g. BSCS 2024 Curriculum" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={control}
                    name="programId"
                    render={({ field }) => (
                      <FormItem className="min-w-0">
                        <FormLabel>Program</FormLabel>
                        <Select
                          value={field.value}
                          onValueChange={field.onChange}
                        >
                          <FormControl>
                            <SelectTrigger className="w-full">
                              <SelectValue placeholder="Select program" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {programs.map((program) => (
                              <SelectItem key={program.id} value={program.id}>
                                {program.id} · {program.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* Main Planner Workspace */}
                <div className="flex flex-col gap-4 w-full min-w-0">
                  {/* Year Navigation Bar */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0 w-full min-w-0">
                    <div className="inline-flex gap-1 bg-muted/60 p-1 rounded-lg border max-w-full overflow-x-auto no-scrollbar">
                      {[1, 2, 3, 4].map((year) => (
                        <Button
                          key={year}
                          type="button"
                          variant={activeYearTab === year ? "secondary" : "ghost"}
                          size="sm"
                          onClick={() => {
                            setActiveYearTab(year);
                            setEditingIndex(null);
                          }}
                          className={cn(
                            "text-xs px-3 h-7 font-medium shrink-0 whitespace-nowrap",
                            activeYearTab === year && "bg-background shadow-xs text-foreground font-semibold"
                          )}
                        >
                          {year}{getOrdinalSuffix(year)} Year
                        </Button>
                      ))}
                    </div>
                    <span className="text-xs font-mono text-muted-foreground self-start sm:self-auto shrink-0 whitespace-nowrap">
                      {watchedCourses.length} total {watchedCourses.length === 1 ? "course" : "courses"} mapped
                    </span>
                  </div>

                  {/* Curricula Semesters Grid Split */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full min-w-0">
                    {["1st Semester", "2nd Semester"].map((semester) => {
                      const semesterCourses = getSemesterCourses(activeYearTab, semester);

                      return (
                        <div
                          key={semester}
                          className="flex flex-col border rounded-lg bg-card shadow-2xs h-[300px] overflow-hidden w-full min-w-0"
                        >
                          {/* Semester Header */}
                          <div className="px-3 py-2 border-b bg-muted/20 flex items-center justify-between shrink-0">
                            <span className="text-xs font-bold font-mono tracking-wide uppercase text-foreground/90">
                              {semester === "1st Semester" ? "First Semester" : "Second Semester"}
                            </span>
                            <span className="text-[11px] font-mono text-muted-foreground bg-muted px-1.5 py-0.5 rounded-full">
                              {semesterCourses.length} mapped
                            </span>
                          </div>

                          {/* Course List Scrollbox */}
                          <ScrollArea className="flex-1 min-h-0">
                            <div className="p-2 flex flex-col gap-1.5">
                              {semesterCourses.length === 0 ? (
                                <div className="flex items-center justify-center border border-dashed rounded-md p-6 text-center">
                                  <span className="text-xs text-muted-foreground">No courses assigned</span>
                                </div>
                              ) : (
                                semesterCourses.map(({ field, index }) => {
                                  // Find the full course code/title option
                                  const courseOpt = courses.find((c) => c.id === field.courseId);

                                  return (
                                    <div
                                      key={field.id}
                                      className="group flex flex-col gap-1.5 rounded-md px-2.5 py-1.5 bg-muted/35 hover:bg-muted/65 transition-colors"
                                    >
                                      <div className="flex items-center justify-between gap-2 min-w-0">
                                        <div className="flex items-center gap-2 min-w-0 flex-1">
                                          <span className="font-mono bg-primary/10 text-primary text-xs font-semibold px-1.5 py-0.5 rounded shrink-0 whitespace-nowrap">
                                            {courseOpt?.courseCode ?? "Code"}
                                          </span>
                                          <span
                                            className="text-xs font-medium text-foreground truncate block min-w-0"
                                            title={courseOpt?.title}
                                          >
                                            {courseOpt?.title ?? "Select Course..."}
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-0.5 shrink-0 opacity-70 group-hover:opacity-100 transition-opacity">
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            onClick={() => setEditingIndex(editingIndex === index ? null : index)}
                                            className="size-6 p-0 rounded-md text-muted-foreground hover:text-foreground"
                                            title="Course details (prerequisites/description)"
                                          >
                                            <Settings2 className="size-3.5" />
                                          </Button>
                                          <Button
                                            type="button"
                                            variant="ghost"
                                            onClick={() => {
                                              if (editingIndex === index) setEditingIndex(null);
                                              remove(index);
                                            }}
                                            className="size-6 p-0 rounded-md text-muted-foreground hover:text-destructive"
                                          >
                                            <Trash2 className="size-3.5" />
                                          </Button>
                                        </div>
                                      </div>

                                      {/* Collapsible Row Details Form */}
                                      <PlacementDetailsFields
                                        control={control}
                                        namePrefix={`courses.${index}`}
                                        expanded={editingIndex === index}
                                        variant="board"
                                      />
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          </ScrollArea>

                          {/* Semester Footer: Add Course Dropdown */}
                          <div className="p-2 border-t bg-muted/10 shrink-0">
                            <Popover>
                              <PopoverTrigger asChild>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="w-full text-xs h-7 bg-background border-dashed hover:bg-muted/40 gap-1"
                                >
                                  <PlusIcon className="size-3" />
                                  <span>Add Course</span>
                                </Button>
                              </PopoverTrigger>
                              <PopoverContent className="w-[min(380px,calc(100vw-2rem))] p-0" align="start">
                                <Command>
                                  <CommandInput placeholder="Search course code or title..." className="h-8 text-xs" />
                                  <CommandList className="max-h-[250px] overflow-y-auto">
                                    <CommandEmpty className="py-2 text-xs text-center text-muted-foreground">
                                      No courses found
                                    </CommandEmpty>
                                    <CommandGroup>
                                      {courses.map((course) => {
                                        // A course is selected if it is mapped to ANY semester in the curriculum
                                        const mappedEntry = watchedCourses.find((wc) => wc.courseId === course.id);
                                        const isSelected = !!mappedEntry;
                                        
                                        // Show custom message indicating where it's mapped if it's in another semester
                                        const isCurrentSemester = mappedEntry && 
                                          mappedEntry.yearLevel.includes(activeYearTab) && 
                                          mappedEntry.semester === semester;

                                        return (
                                          <CommandItem
                                            key={course.id}
                                            value={`${course.courseCode} ${course.title}`}
                                            onSelect={() => {
                                              if (isSelected) {
                                                const origIndex = fields.findIndex((f) => f.courseId === course.id);
                                                if (origIndex !== -1) remove(origIndex);
                                              } else {
                                                handleAddCourse(activeYearTab, semester, course.id);
                                              }
                                            }}
                                            className="text-xs flex items-center justify-between gap-2 cursor-pointer"
                                          >
                                            <div className="flex items-center min-w-0 flex-1 gap-1.5">
                                              <Check
                                                className={cn(
                                                  "size-3.5 shrink-0",
                                                  isSelected ? "opacity-100" : "opacity-0"
                                                )}
                                              />
                                              <span className="font-mono font-bold shrink-0 whitespace-nowrap">{course.courseCode}</span>
                                              <span className="truncate block min-w-0" title={course.title}>{course.title}</span>
                                            </div>
                                            {isSelected && !isCurrentSemester && (
                                              <span className="text-[10px] text-muted-foreground bg-muted border px-1 py-0.5 rounded shrink-0 whitespace-nowrap">
                                                Mapped ({mappedEntry.yearLevel.map((lvl) => `${lvl}${getOrdinalSuffix(lvl)}`).join("/")} · {mappedEntry.semester})
                                              </span>
                                            )}
                                          </CommandItem>
                                        );
                                      })}
                                    </CommandGroup>
                                  </CommandList>
                                </Command>
                              </PopoverContent>
                            </Popover>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {error ? (
                  <p className="text-destructive text-xs shrink-0">{error}</p>
                ) : null}
              </div>
            </ScrollArea>

            {/* Pinned Solid Footer */}
            <div className="p-4 sm:p-6 py-3 sm:py-4 border-t bg-background shrink-0 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting
                  ? isEditMode
                    ? "Saving..."
                    : "Creating..."
                  : isEditMode
                    ? "Save changes"
                    : "Create Curriculum"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
