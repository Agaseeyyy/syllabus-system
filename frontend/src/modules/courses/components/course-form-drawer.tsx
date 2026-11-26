"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm } from "react-hook-form";
import type { Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle } from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { authClient } from "@/shared/lib/auth/auth-client";

import type { AdminCourse, CurriculumOption, InstructorOption } from "@/modules/courses/types/curriculum";
import type { CourseOption } from "@/modules/courses/components/curriculum-course-picker";
import { PlacementEntryCard } from "@/modules/courses/components/placement-entry-card";
import { CurriculumPlacementPicker } from "@/modules/courses/components/curriculum-placement-picker";
import { canWritePlacement } from "@/modules/courses/lib/placement-authority";
import {
  courseSchema,
  normalizeSemesterValue,
  type CourseFormValues,
} from "@/modules/courses/lib/schemas";
import { parseCodeList } from "@/modules/courses/utils/code-list";
import { saveCourse } from "@/modules/courses/actions/save-course.action";
import { Button } from "@/shared/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/shared/components/ui/drawer";
import { Input } from "@/shared/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/shared/components/ui/toggle-group";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/shared/components/ui/form";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  course?: AdminCourse;
  curricula: CurriculumOption[];
  instructors?: InstructorOption[];
  courses?: CourseOption[];
};

export function CourseFormDrawer({
  open,
  onOpenChange,
  mode,
  course,
  curricula,
  instructors,
  courses,
}: Props) {
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const form = useForm<CourseFormValues>({
    resolver: zodResolver(courseSchema) as Resolver<CourseFormValues>,
    defaultValues: {
      courseCode: "",
      title: "",
      units: 3,
      lectureHours: 3,
      labHours: 0,
      curriculumEntries: [],
    },
  });
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const { control, reset, handleSubmit, watch } = form;
  const { fields, append, remove } = useFieldArray({
    control,
    name: "curriculumEntries",
  });

  const watchedEntries = watch("curriculumEntries") || [];
  const hasLaboratory = Number(watch("labHours") ?? 0) > 0;

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (mode === "edit" && course) {
      reset({
        courseCode: course.courseCode,
        title: course.title,
        units: course.units,
        lectureHours: course.classes.find((c) => c.type === "LECTURE")?.hours ?? 0,
        labHours: course.classes.find((c) => c.type === "LAB")?.hours ?? 0,
        curriculumEntries: course.curriculum.map((entry) => ({
          curriculumId: entry.curriculumId,
          yearLevel: entry.yearLevel,
          semester: normalizeSemesterValue(entry.semester),
          courseDescription: entry.courseDescription ?? "",
          prerequisites: parseCodeList(entry.prerequisites),
          corequisites: parseCodeList(entry.corequisites),
        })),
      });
    } else {
      reset({
        courseCode: "",
        title: "",
        units: 3,
        lectureHours: 3,
        labHours: 0,
        curriculumEntries: [],
      });
    }
  }, [open, mode, course, reset]);

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    startTransition(async () => {
      try {
        const result = await saveCourse({
          mode,
          courseId: course?.id,
          payload: values,
        });
        if (result.success) {
          const notices = "notices" in result ? (result.notices ?? []) : [];
          toast.success(
            mode === "create" ? "Created course." : "Updated course.",
            notices.length > 0
              ? {
                  description: `${notices.length} placements were not changed. ${notices.join(" ")}`,
                }
              : {},
          );
          onOpenChange(false);
          router.refresh();
        } else {
          setError(result.errors ?? null);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "An unexpected error occurred");
      }
    });
  });

  return (
    <Drawer open={open} onOpenChange={onOpenChange} direction="right">
      <DrawerContent className="w-full sm:max-w-xl flex flex-col h-full overflow-hidden">
        <DrawerHeader className="shrink-0">
          <DrawerTitle>
            {mode === "create" ? "New Course" : "Edit Course"}
          </DrawerTitle>
          <DrawerDescription>
            Define the course details and the curricula placements it belongs to.
          </DrawerDescription>
        </DrawerHeader>

        <Form {...form}>
          <form
            onSubmit={onSubmit}
            className="pt-4 flex-1 flex flex-col min-h-0 overflow-hidden"
          >
            {error && (
              <div className="px-6 pt-4 shrink-0">
                <Alert variant="destructive">
                  <AlertCircle className="size-4" />
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              </div>
            )}

            {/* Right/left drawers drag on any horizontal pointer move (vaul
                shouldDrag returns true for side drawers unless blocked), so
                select text here would move the sheet. Mark the body no-drag. */}
            <div
              data-vaul-no-drag
              className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-6 min-h-0"
            >
              <Alert>
                <AlertDescription>
                  Prerequisites and co-requisites are managed in Curriculum.
                  SIAS sync does not fill them.
                </AlertDescription>
              </Alert>

              <section className="flex flex-col gap-4">
                <h3 className="text-sm font-semibold text-foreground">
                  Course Information
                </h3>

                <FormItem>
                  <div className="flex items-center justify-between gap-3">
                    <FormLabel id="course-type-label">Course type</FormLabel>
                    <ToggleGroup
                      type="single"
                      variant="outline"
                      size="sm"
                      aria-labelledby="course-type-label"
                      value={hasLaboratory ? "lab" : "non-lab"}
                      disabled={isPending}
                      onValueChange={(value) => {
                        if (!value) return;
                        const checked = value === "lab";
                        form.setValue("labHours", checked ? 3 : 0, { shouldDirty: true, shouldValidate: true });
                        form.setValue("lectureHours", checked ? 2 : 3, { shouldDirty: true, shouldValidate: true });
                      }}
                    >
                      <ToggleGroupItem value="non-lab">Non-Lab</ToggleGroupItem>
                      <ToggleGroupItem value="lab">Lab</ToggleGroupItem>
                    </ToggleGroup>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {hasLaboratory ? "Lab defaults: 3 laboratory hours and 2 lecture hours." : "Non-Lab defaults: 0 laboratory hours and 3 lecture hours."} You can adjust the hours below.
                  </p>
                </FormItem>

                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={control}
                    name="courseCode"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Course Code</FormLabel>
                        <FormControl>
                          <Input placeholder="CS 101" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={control}
                    name="units"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Units</FormLabel>
                        <FormControl>
                          <Input type="number" min={1} {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={control}
                    name="lectureHours"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Lecture Hours (LEC)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min={0}
                            placeholder="e.g. 3"
                            {...field}
                            value={field.value ?? ""}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={control}
                    name="labHours"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Laboratory Hours (LAB)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            min={0}
                            placeholder="e.g. 3"
                            {...field}
                            value={field.value ?? ""}
                          />
                        </FormControl>
                        <p className="text-xs text-muted-foreground">{Number(field.value ?? 0) > 0 ? "LAB grading: class standing 40%, examination 30%, project 30%." : "Non-LAB grading: class standing 50%, examination 30%, project 20%."}</p>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={control}
                  name="title"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Title</FormLabel>
                      <FormControl>
                        <Input placeholder="Introduction to Computing" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </section>

              <section className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-sm font-semibold text-foreground">
                      Curriculum Placements
                    </h3>
                    {watchedEntries.length > 0 && (
                      <span className="size-4 rounded-full bg-primary/10 text-primary text-xs flex items-center justify-center font-bold font-mono">
                        {watchedEntries.length}
                      </span>
                    )}
                  </div>

                  <CurriculumPlacementPicker
                    curricula={curricula}
                    selectedIds={watchedEntries.map((e) => e.curriculumId)}
                    onToggle={(curriculumId) => {
                      const index = fields.findIndex((e) => e.curriculumId === curriculumId);
                      if (index !== -1) {
                        remove(index);
                      } else {
                        append({
                          curriculumId,
                          yearLevel: [1],
                          semester: "1st Semester",
                          courseDescription: "",
                          prerequisites: [],
                          corequisites: [],
                        });
                      }
                    }}
                  />
                </div>

                {fields.length === 0 ? (
                  <div className="flex flex-col items-center justify-center p-8 border border-dashed rounded-xl bg-muted/10 text-center">
                    <p className="text-xs text-muted-foreground">
                      Click “Add Placements” to assign this course to curricula.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {fields.map((row, index) => {
                      const currInfo = curricula.find((c) => c.id === row.curriculumId);
                      const storedPlacement = course?.curriculum.find(
                        (entry) => entry.curriculumId === row.curriculumId,
                      );
                      const canWrite = canWritePlacement(
                        session?.user?.role,
                        session?.user?.id,
                        storedPlacement,
                      );

                      return (
                        <PlacementEntryCard
                          key={row.id}
                          curriculumName={currInfo?.name}
                          control={control}
                          namePrefix={`curriculumEntries.${index}`}
                          instructors={instructors}
                          courseOptions={courses}
                          excludeCourseId={course?.id}
                          canWrite={canWrite}
                          onRemove={() => remove(index)}
                        />
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {form.formState.errors.curriculumEntries && (
              <p className="text-destructive text-xs px-6 py-1">
                {form.formState.errors.curriculumEntries.message}
              </p>
            )}

            <div className="shrink-0 border-t px-6 py-4 flex items-center justify-end gap-2 bg-muted/10">
              <DrawerClose asChild>
                <Button type="button" variant="outline" disabled={isPending}>
                  Cancel
                </Button>
              </DrawerClose>
              <Button type="submit" disabled={isPending}>
                {isPending
                  ? mode === "create"
                    ? "Creating..."
                    : "Saving..."
                  : mode === "create"
                    ? "Create Course"
                    : "Save Changes"}
              </Button>
            </div>
          </form>
        </Form>
      </DrawerContent>
    </Drawer>
  );
}
