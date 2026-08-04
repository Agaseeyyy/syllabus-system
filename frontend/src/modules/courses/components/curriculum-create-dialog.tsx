"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, Trash2, Settings2, Check } from "lucide-react";
import { z } from "zod";

import {
  createCurriculum,
} from "@/modules/courses/actions/create-curriculum.action";
import { getCurriculumById } from "@/modules/courses/actions/get-curriculum.action";
import {
  updateCurriculum,
} from "@/modules/courses/actions/update-curriculum.action";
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
import { Textarea } from "@/shared/components/ui/textarea";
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

const courseEntrySchema = z.object({
  courseId: z.string().min(1, "Select a course"),
  yearLevel: z
    .array(z.number().int().min(1).max(6))
    .min(1, "At least one year"),
  semester: z.string().min(1, "Semester is required"),
  courseDescription: z.string().optional().nullable(),
  prerequisites: z.string().optional().nullable(),
});

const schema = z.object({
  name: z.string().min(1, "Curriculum name is required"),
  programId: z.string().min(1, "Program is required"),
  courses: z.array(courseEntrySchema),
});

type Values = z.infer<typeof schema>;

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
  curriculumToEdit?: { id: string; name: string; programId: string } | null;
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
  const form = useForm<Values>({
    resolver: zodResolver(schema as any) as any,
    defaultValues: { name: "", programId: programs[0]?.id ?? "", courses: [] },
  });
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Navigation states for visual semester board
  const [activeYearTab, setActiveYearTab] = useState<number>(1);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

  const { control, reset, watch } = form;

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (curriculumToEdit?.id) {
      setIsLoading(true);
      getCurriculumById(curriculumToEdit.id)
        .then((result) => {
          if (result.ok) {
            reset({
              name: result.data.name,
              programId: result.data.programId,
              courses: result.data.courses.map((c: { courseId: string; yearLevel: number | number[]; semester: string; courseDescription?: string | null; prerequisites?: string | null }) => ({
                courseId: c.courseId,
                yearLevel: Array.isArray(c.yearLevel)
                  ? c.yearLevel
                  : [c.yearLevel],
                semester: c.semester.replace(/\s*Semester$/, ""),
                courseDescription: c.courseDescription ?? null,
                prerequisites: c.prerequisites ?? null,
              })),
            });
          } else {
            setError(result.error ?? null);
          }
        })
        .finally(() => setIsLoading(false));
    } else {
      reset({ name: "", programId: programs[0]?.id ?? "", courses: [] });
    }
  }, [open, curriculumToEdit, reset, programs]);
  const { fields, append, remove } = useFieldArray({
    control,
    name: "courses",
  });

  const availableCourses = courses;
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
      <DialogContent className="max-h-[95vh] sm:max-w-5xl flex flex-col p-6 overflow-hidden">
        <DialogHeader className="shrink-0">
          <DialogTitle>{isEditMode ? "Edit Curriculum" : "New Curriculum Planner"}</DialogTitle>
          <DialogDescription>
            {isEditMode
              ? "Update the curriculum details, courses, and mappings."
              : "Configure the year and semester layout for the new curriculum program."}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={onSubmit} className="flex flex-col gap-6 flex-1 min-h-0 overflow-hidden">
            {/* Top Config: Curriculum Name + Program */}
            <div className="shrink-0 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                control={control}
                name="name"
                render={({ field }) => (
                  <FormItem>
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
                  <FormItem>
                    <FormLabel>Program</FormLabel>
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select program" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {programs.map((program) => (
                          <SelectItem key={program.id} value={program.id}>
                            {program.id} — {program.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* Main Visual Board Workspace */}
            <div className="flex-1 min-h-0 flex flex-col gap-4 border rounded-xl p-4 bg-muted/5">
              {/* Year Navigation Bar */}
              <div className="flex items-center justify-between border-b pb-3 shrink-0">
                <div className="flex gap-1 bg-muted/60 p-1 rounded-lg border">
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
                        "text-xs px-3 font-semibold",
                        activeYearTab === year && "bg-background shadow-xs text-foreground"
                      )}
                    >
                      {year}{getOrdinalSuffix(year)} Year
                    </Button>
                  ))}
                </div>
                <span className="text-xs font-mono text-muted-foreground bg-muted/50 border px-2 py-0.5 rounded uppercase">
                  {watchedCourses.length} total {watchedCourses.length === 1 ? "course" : "courses"} mapped
                </span>
              </div>

              {/* Curricula Semesters Grid Split */}
              <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-4">
                {["1st", "2nd"].map((semester) => {
                  const semesterCourses = getSemesterCourses(activeYearTab, semester);

                  return (
                    <div
                      key={semester}
                      className="flex flex-col border rounded-xl bg-card/45 min-h-0 shadow-xs"
                    >
                      {/* Semester Header */}
                      <div className="px-4 py-3 border-b bg-muted/15 flex items-center justify-between shrink-0">
                        <span className="text-xs font-bold font-mono tracking-wide uppercase text-foreground/80">
                          {semester === "1st" ? "First Semester" : "Second Semester"}
                        </span>
                        <span className="text-xs font-mono text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                          {semesterCourses.length} mapped
                        </span>
                      </div>

                      {/* Course List Scrollbox */}
                      <ScrollArea className="flex-1 min-h-0">
                        <div className="p-3 flex flex-col gap-2">
                          {semesterCourses.length === 0 ? (
                            <div className="flex items-center justify-center border border-dashed rounded-lg p-6 bg-card/20 text-center">
                              <span className="text-xs text-muted-foreground">No courses assigned</span>
                            </div>
                          ) : (
                            semesterCourses.map(({ field, index }) => {
                              // Find the full course code/title option
                              const courseOpt = availableCourses.find((c) => c.id === field.courseId);

                              return (
                                <div
                                  key={field.id}
                                  className={cn(
                                    "group flex flex-col gap-2 rounded-lg border p-2.5 bg-card/60 transition-all",
                                    "hover:border-primary/20 hover:bg-card"
                                  )}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="min-w-0">
                                      <span className="font-mono bg-primary/5 text-primary text-xs font-bold border border-primary/10 px-1.5 py-0.5 rounded mr-2">
                                        {courseOpt?.courseCode ?? "Code"}
                                      </span>
                                      <span className="text-xs font-medium text-foreground truncate">
                                        {courseOpt?.title ?? "Select Course..."}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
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
                                  {editingIndex === index && (
                                    <div className="mt-2 pt-2 border-t border-border/50 flex flex-col gap-2.5 animate-in fade-in duration-200">
                                      <FormField
                                        control={control}
                                        name={`courses.${index}.prerequisites`}
                                        render={({ field: inputField }) => (
                                          <FormItem>
                                            <FormLabel className="text-xs font-semibold text-muted-foreground">Prerequisites</FormLabel>
                                            <FormControl>
                                              <Input
                                                placeholder="e.g. CS 100"
                                                {...inputField}
                                                value={inputField.value ?? ""}
                                                className="text-xs h-7 px-2"
                                              />
                                            </FormControl>
                                            <FormMessage />
                                          </FormItem>
                                        )}
                                      />
                                      <FormField
                                        control={control}
                                        name={`courses.${index}.courseDescription`}
                                        render={({ field: inputField }) => (
                                          <FormItem>
                                            <FormLabel className="text-xs font-semibold text-muted-foreground">Course Description (Override)</FormLabel>
                                            <FormControl>
                                              <Textarea
                                                rows={2}
                                                {...inputField}
                                                value={inputField.value ?? ""}
                                                className="text-xs min-h-[44px] px-2 py-1"
                                              />
                                            </FormControl>
                                            <FormMessage />
                                          </FormItem>
                                        )}
                                      />
                                    </div>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </ScrollArea>

                      {/* Semester Footer: Add Course Dropdown */}
                      <div className="p-3 border-t bg-muted/5 shrink-0">
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="w-full text-xs h-8 bg-background border-dashed hover:bg-muted/30 gap-1"
                            >
                              <PlusIcon className="size-3.5" />
                              <span>Add Courses to Semester</span>
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-[min(320px,calc(100vw-2rem))] p-0" align="start">
                            <Command>
                              <CommandInput placeholder="Search course code or title..." className="h-8 text-xs" />
                              <CommandList className="max-h-[250px] overflow-y-auto">
                                <CommandEmpty className="py-2 text-xs text-center text-muted-foreground">
                                  No courses found
                                </CommandEmpty>
                                <CommandGroup>
                                  {availableCourses.map((course) => {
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
                                        className="text-xs flex items-center justify-between cursor-pointer"
                                      >
                                        <div className="flex items-center min-w-0">
                                          <Check
                                            className={cn(
                                              "mr-2 size-3.5 shrink-0",
                                              isSelected ? "opacity-100" : "opacity-0"
                                            )}
                                          />
                                          <span className="font-mono font-bold mr-1.5 shrink-0">{course.courseCode}</span>
                                          <span className="truncate">{course.title}</span>
                                        </div>
                                        {isSelected && !isCurrentSemester && (
                                          <span className="text-xs text-muted-foreground bg-muted border px-1 rounded ml-1 shrink-0">
                                            Mapped ({mappedEntry.yearLevel.map((lvl) => `${lvl}${getOrdinalSuffix(lvl)} Year`).join("/")} · {mappedEntry.semester})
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

            <DialogFooter className="shrink-0 border-t pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isLoading}>
                {isEditMode ? "Save changes" : "Create Curriculum"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
