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
import { SyncCoursesButton } from "@/modules/courses/components/sync-courses-button";
import {
  programPlanSchema,
  normalizeSemesterValue,
  type ProgramPlanFormValues,
} from "@/modules/courses/lib/schemas";
import { parseCodeList } from "@/modules/courses/utils/code-list";
import type { ProgramPlanEditTarget } from "@/modules/courses/types/program-plan";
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
import { Form } from "@/shared/components/ui/form";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";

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
      <DialogContent className="max-h-(--max-height-dialog-tall) overflow-y-auto sm:max-w-4xl">
        <Form {...form}>
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Edit course load</DialogTitle>
              <DialogDescription>
                Update the courses and their year/semester for this program.
              </DialogDescription>
            </DialogHeader>

            <ProgramConfigFields plan={planToEdit} />

            <Tabs
              value={String(activeYearTab)}
              onValueChange={(value) => {
                setActiveYearTab(Number(value));
                setEditingIndex(null);
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <TabsList>
                  {[1, 2, 3, 4].map((year) => (
                    <TabsTrigger key={year} value={String(year)}>
                      {year}{getOrdinalSuffix(year)} Year
                    </TabsTrigger>
                  ))}
                </TabsList>
                <span className="text-sm text-muted-foreground">
                  {watchedCourses.length} total {watchedCourses.length === 1 ? "course" : "courses"} mapped
                </span>
              </div>

              {[1, 2, 3, 4].map((year) => (
                <TabsContent key={year} value={String(year)}>
                  <div className="grid gap-4 md:grid-cols-2">
                    {["1st Semester", "2nd Semester"].map((semester) => {
                      const semesterCourses = getSemesterCourses(year, semester);

                      return (
                        <div key={semester} className="flex flex-col gap-2">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-medium">
                              {semester === "1st Semester" ? "First Semester" : "Second Semester"}
                            </h3>
                            <span className="text-xs text-muted-foreground">
                              {semesterCourses.length} mapped
                            </span>
                          </div>

                          {semesterCourses.length === 0 ? (
                            <p className="text-sm text-muted-foreground">
                              No courses assigned.
                            </p>
                          ) : (
                            <div className="flex flex-col divide-y">
                              {semesterCourses.map(({ field, index }) => {
                                const courseOpt = courses.find((c) => c.id === field.courseId);

                                return (
                                  <div key={field.id} className="py-2 first:pt-0 last:pb-0">
                                    <SemesterCourseRow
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
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          <ProgramCoursePicker
                            courses={courses}
                            mappedCourses={watchedCourses}
                            activeYear={year}
                            semester={semester}
                            onCourseSelect={(courseId) => handleToggleCourse(semester, courseId)}
                          />
                        </div>
                      );
                    })}
                  </div>
                </TabsContent>
              ))}
            </Tabs>

            {error ? (
              <p className="text-sm text-destructive">{error}</p>
            ) : null}

            <DialogFooter className="sm:justify-between">
              <SyncCoursesButton
                variant="outline"
                onSynced={() => onOpenChange(false)}
              />
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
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
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
