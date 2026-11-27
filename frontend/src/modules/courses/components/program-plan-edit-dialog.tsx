"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm } from "react-hook-form";
import type { Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import {
  updateProgramPlan,
} from "@/modules/courses/actions/update-program-plan.action";
import { SemesterCourseRow } from "@/modules/courses/components/semester-course-row";
import {
  ProgramCoursePicker,
  type CourseOption,
} from "@/modules/courses/components/program-course-picker";
import { ProgramConfigFields } from "@/modules/courses/components/program-config-fields";
import {
  programPlanSchema,
  normalizeSemesterValue,
  type ProgramPlanFormValues,
} from "@/modules/courses/lib/schemas";
import { parseCodeList } from "@/modules/courses/utils/code-list";
import type { ProgramPlanEditTarget } from "@/modules/courses/types/program-plan";
import { getOrdinalSuffix } from "@/shared/utils/utils";
import { Button } from "@/shared/components/ui/button";
import { Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Form } from "@/shared/components/ui/form";
import { ScrollArea } from "@/shared/components/ui/scroll-area";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courses?: CourseOption[];
  planToEdit: ProgramPlanEditTarget;
  onSuccess?: () => void;
};

export function ProgramPlanEditDialog({
  open,
  onOpenChange,
  courses = [],
  planToEdit,
  onSuccess,
}: Props) {
  const router = useRouter();
  const form = useForm<ProgramPlanFormValues>({
    resolver: zodResolver(programPlanSchema) as Resolver<ProgramPlanFormValues>,
    defaultValues: { name: planToEdit.name, programId: planToEdit.programId, courses: [] },
  });
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Navigation states for visual semester board
  const [activeYearTab, setActiveYearTab] = useState<number>(1);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

  const { control, reset, watch } = form;

  useEffect(() => {
    if (!open) return;
    setError(null);
    reset({
      name: planToEdit.name,
      programId: planToEdit.programId,
      courses: planToEdit.entries.map((c) => ({
        courseId: c.courseId,
        yearLevel: Array.isArray(c.yearLevel) ? c.yearLevel : [c.yearLevel],
        semester: normalizeSemesterValue(c.semester),
        courseDescription: c.courseDescription ?? null,
        prerequisites: parseCodeList(c.prerequisites),
        corequisites: parseCodeList(c.corequisites),
      })),
    });
  }, [open, planToEdit, reset]);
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
      prerequisites: [],
      corequisites: [],
    });
  };

  const handleToggleCourse = (semester: string, courseId: string) => {
    const isMapped = watchedCourses.some((wc) => wc.courseId === courseId);
    if (isMapped) {
      const origIndex = fields.findIndex((f) => f.courseId === courseId);
      if (origIndex !== -1) remove(origIndex);
    } else {
      handleAddCourse(activeYearTab, semester, courseId);
    }
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    startTransition(async () => {
      const result = await updateProgramPlan(planToEdit.id, {
        courses: values.courses,
      });
      if (result.success) {
        setEditingIndex(null);
        onSuccess?.();
        onOpenChange(false);
        router.refresh();
      } else {
        setError(result.errors ?? null);
      }
    });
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
      <DialogContent className="w-(--width-dialog-flush-sm) sm:w-full sm:max-w-5xl lg:max-w-6xl h-(--height-sheet) max-h-(--max-height-sheet) md:h-(--height-sheet-md) md:max-h-212.5 flex flex-col overflow-hidden">
        <Form {...form}>
          <form onSubmit={onSubmit} className="flex flex-col h-full min-h-0 w-full overflow-hidden">
            {/* Modal Header */}
            <div className="p-4 sm:p-6 pb-3 sm:pb-4 border-b shrink-0 bg-background">
              <DialogHeader>
                <DialogTitle>Edit program plan</DialogTitle>
                <DialogDescription>
                  Update the year and semester placement of courses in this program.
                </DialogDescription>
              </DialogHeader>
            </div>

            {/* Scrollable Form Content via ScrollArea */}
            <ScrollArea className="flex-1 min-h-0 w-full">
              <div className="p-4 sm:p-6 flex flex-col gap-4 w-full min-w-0">
                <ProgramConfigFields plan={planToEdit} />

                {/* Main Planner Workspace */}
                <div className="flex flex-col gap-4 w-full min-w-0">
                  {/* Year Navigation Bar */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0 w-full min-w-0">
                    <div className="inline-flex gap-1 bg-muted/60 p-1 rounded-lg border max-w-full overflow-x-auto no-scrollbar">
                      {[1, 2, 3, 4].map((year) => (
                        <Button
                          key={year}
                          type="button"
                          variant="tab"
                          size="sm"
                          aria-selected={activeYearTab === year}
                          onClick={() => {
                            setActiveYearTab(year);
                            setEditingIndex(null);
                          }}
                        >
                          {year}{getOrdinalSuffix(year)} Year
                        </Button>
                      ))}
                    </div>
                    <span className="text-xs font-mono text-muted-foreground self-start sm:self-auto shrink-0 whitespace-nowrap">
                      {watchedCourses.length} total {watchedCourses.length === 1 ? "course" : "courses"} mapped
                    </span>
                  </div>

                  {/* ProgramPlans Semesters Grid Split */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full min-w-0">
                    {["1st Semester", "2nd Semester"].map((semester) => {
                      const semesterCourses = getSemesterCourses(activeYearTab, semester);

                      return (
                        <div
                          key={semester}
                          className="flex flex-col border rounded-lg bg-card shadow-2xs h-75 overflow-hidden w-full min-w-0"
                        >
                          {/* Semester Header */}
                          <div className="px-3 py-2 border-b bg-muted/20 flex items-center justify-between shrink-0">
                            <span className="text-xs font-bold font-mono tracking-wide uppercase text-foreground/90">
                              {semester === "1st Semester" ? "First Semester" : "Second Semester"}
                            </span>
                            <span className="text-xs font-mono text-muted-foreground bg-muted px-1.5 py-0.5 rounded-full">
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
                                    <SemesterCourseRow
                                      key={field.id}
                                      courseOpt={courseOpt}
                                      index={index}
                                      isEditing={editingIndex === index}
                                      control={control}
                                      courseOptions={courses}
                                      onToggleEdit={() =>
                                        setEditingIndex(editingIndex === index ? null : index)
                                      }
                                      onRemove={() => {
                                        if (editingIndex === index) setEditingIndex(null);
                                        remove(index);
                                      }}
                                    />
                                  );
                                })
                              )}
                            </div>
                          </ScrollArea>

                          {/* Semester Footer: Add Course Dropdown */}
                          <ProgramCoursePicker
                            courses={courses}
                            mappedCourses={watchedCourses}
                            activeYear={activeYearTab}
                            semester={semester}
                            onCourseSelect={(courseId) => handleToggleCourse(semester, courseId)}
                          />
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
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Saving..." : "Save changes"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
