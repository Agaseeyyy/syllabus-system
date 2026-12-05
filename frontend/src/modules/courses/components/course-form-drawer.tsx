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

import type { AdminCourse, ProgramPlanOption, InstructorOption } from "@/modules/courses/types/program-plan";
import type { CourseOption } from "@/modules/courses/components/program-course-picker";
import { PlacementEntryCard } from "@/modules/courses/components/placement-entry-card";
import { ProgramPlacementPicker } from "@/modules/courses/components/program-placement-picker";
import { canWritePlacement } from "@/modules/courses/lib/placement-authority";
import {
  courseSchema,
  editCourseSchema,
  normalizeSemesterValue,
  type CourseFormValues,
} from "@/modules/courses/lib/schemas";
import { parseCodeList } from "@/modules/courses/utils/code-list";
import { saveCourse } from "@/modules/courses/actions/save-course.action";
import { saveElectiveMapping } from "@/modules/courses/actions/save-elective-mapping.action";
import type { ElectiveMapping } from "@/modules/courses/data/get-elective-mappings";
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
import { Switch } from "@/shared/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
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
  programPlans: ProgramPlanOption[];
  instructors?: InstructorOption[];
  courses?: CourseOption[];
  electiveSlots?: { siasCode: string; label: string }[];
  electiveProgramId?: string;
  electiveMappings?: ElectiveMapping[];
};

export function CourseFormDrawer({
  open,
  onOpenChange,
  mode,
  course,
  programPlans,
  instructors,
  courses,
  electiveSlots = [],
  electiveProgramId,
  electiveMappings = [],
}: Props) {
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const schema = mode === "edit" ? editCourseSchema : courseSchema;
  const form = useForm<CourseFormValues>({
    resolver: zodResolver(schema) as Resolver<CourseFormValues>,
    defaultValues: {
      courseCode: "",
      title: "",
      units: 3,
      lectureHours: 3,
      labHours: 0,
      programEntries: [],
    },
  });
  const [error, setError] = useState<string | null>(null);
  const [placeInLoad, setPlaceInLoad] = useState(false);
  const [electiveSlot, setElectiveSlot] = useState("");
  const [isPending, startTransition] = useTransition();

  const { control, reset, handleSubmit, watch, setValue } = form;
  const { fields, append, remove } = useFieldArray({
    control,
    name: "programEntries",
  });

  const watchedEntries = watch("programEntries") || [];
  const hasLaboratory = Number(watch("labHours") ?? 0) > 0;
  // The slot list belongs to one program. Hide it if the form points at a
  // different one, so a slot cannot be saved against the wrong program.
  const slotProgramId = watchedEntries[0]?.programId ?? electiveProgramId;
  const availableSlots =
    electiveProgramId && slotProgramId && slotProgramId !== electiveProgramId
      ? []
      : electiveSlots;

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
        programEntries: course.programCourses.map((entry) => ({
          programId: entry.programId,
          yearLevel: entry.yearLevel,
          semester: normalizeSemesterValue(entry.semester),
          courseDescription: entry.courseDescription ?? "",
          prerequisites: parseCodeList(entry.prerequisites),
          corequisites: parseCodeList(entry.corequisites),
        })),
      });
      setElectiveSlot(
        electiveMappings.find((mapping) => mapping.courseId === course.id)?.siasCode ?? "",
      );
    } else {
      // A new course joins a program catalog; it is not a load placement.
      // Preselect the first program so the select always has a value: a chair
      // has only one, an admin can change it freely.
      const defaultProgramId = electiveProgramId ?? programPlans[0]?.id;
      const defaultEntries = defaultProgramId
        ? [
            {
              programId: defaultProgramId,
              yearLevel: [1],
              semester: "1st Semester",
              courseDescription: "",
              prerequisites: [],
              corequisites: [],
            },
          ]
        : [];
      reset({
        courseCode: "",
        title: "",
        units: 3,
        lectureHours: 3,
        labHours: 0,
        programEntries: defaultEntries,
      });
      setPlaceInLoad(false);
      setElectiveSlot("");
    }
  }, [open, mode, course, programPlans, electiveProgramId, electiveMappings, reset]);

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    startTransition(async () => {
      try {
        const result = await saveCourse({
          mode,
          courseId: course?.id,
          payload: values,
          // A mapped elective supplies the placement; the switch would only
          // compete with the slot.
          catalogOnly:
            mode === "create" ? !placeInLoad || Boolean(electiveSlot) : undefined,
        });
        if (result.success) {
          const previousSlot =
            mode === "edit"
              ? (electiveMappings.find((mapping) => mapping.courseId === course?.id)
                  ?.siasCode ?? "")
              : "";
          // An unplaced course has no program entry in the edit form; the
          // elective slot list already belongs to the chair's program.
          const programId =
            values.programEntries[0]?.programId ?? electiveProgramId;
          const courseId =
            ("courseId" in result ? result.courseId : null) ?? course?.id;

          const programMatchesSlots =
            !electiveProgramId || programId === electiveProgramId;
          if (programMatchesSlots && courseId && programId) {
            if (previousSlot && previousSlot !== electiveSlot) {
              const cleared = await saveElectiveMapping(programId, previousSlot, null);
              if (!cleared.success) toast.error(cleared.error);
            }
            if (electiveSlot) {
              // Re-saving an unchanged slot is intentional: it promotes a
              // mapping saved before the placement swap existed.
              const mapped = await saveElectiveMapping(
                programId,
                electiveSlot,
                courseId,
              );
              if (!mapped.success) toast.error(mapped.error);
            }
          }

          const notices = "notices" in result ? (result.notices ?? []) : [];
          const attached = "attached" in result && result.attached;
          const protectedCount =
            "protectedSyllabi" in result ? result.protectedSyllabi.length : 0;
          const description: string[] = [];
          if (notices.length > 0) {
            description.push(
              attached
                ? notices.join(" ")
                : `${notices.length} placements were not changed. ${notices.join(" ")}`,
            );
          }
          if (protectedCount > 0) {
            description.push(
              `${protectedCount} submitted or approved syllabi kept their frozen metadata.`,
            );
          }
          toast.success(
            attached
              ? "Attached existing course."
              : mode === "create"
                ? "Created course."
                : "Updated course.",
            description.length > 0
              ? { description: description.join(" ") }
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
            {mode === "create"
              ? "Define the course details and the program it belongs to."
              : "Update the course. Submitted and approved syllabi keep their frozen metadata."}
          </DrawerDescription>
        </DrawerHeader>

        <Form {...form}>
          <form
            onSubmit={onSubmit}
            className="flex-1 flex flex-col min-h-0 overflow-hidden"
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
              className="flex-1 overflow-y-auto px-6 py-4 flex flex-col gap-6 min-h-0"
            >
              <section className="flex flex-col gap-4">
                <h3 className="text-sm font-semibold text-foreground">
                  Course Information
                </h3>

                <div className={mode === "create" ? "grid grid-cols-2 gap-3" : "flex flex-col gap-2"}>
                  {mode === "create" ? (
                    <FormItem>
                      <FormLabel>Program</FormLabel>
                      <Select
                        value={watchedEntries[0]?.programId ?? ""}
                        onValueChange={(value) => {
                          setValue("programEntries.0.programId", value, {
                            shouldDirty: true,
                            shouldValidate: true,
                          });
                          if (value !== electiveProgramId) setElectiveSlot("");
                        }}
                        disabled={isPending || programPlans.length === 0}
                      >
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="Select program" />
                        </SelectTrigger>
                        <SelectContent>
                          {programPlans.map((plan) => (
                            <SelectItem key={plan.id} value={plan.id}>
                              {plan.id}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </FormItem>
                  ) : null}
                  <FormItem>
                    <FormLabel>Course type</FormLabel>
                    <ToggleGroup
                      type="single"
                      variant="outline"
                      size="sm"
                      aria-label="Course type"
                      className="w-full"
                      value={hasLaboratory ? "lab" : "non-lab"}
                      disabled={isPending}
                      onValueChange={(value) => {
                        if (!value) return;
                        const checked = value === "lab";
                        form.setValue("labHours", checked ? 3 : 0, { shouldDirty: true, shouldValidate: true });
                        form.setValue("lectureHours", checked ? 2 : 3, { shouldDirty: true, shouldValidate: true });
                      }}
                    >
                      <ToggleGroupItem value="non-lab" className="flex-1">Non-Lab</ToggleGroupItem>
                      <ToggleGroupItem value="lab" className="flex-1">Lab</ToggleGroupItem>
                    </ToggleGroup>
                  </FormItem>
                </div>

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

              {availableSlots.length > 0 ? (
                <section className="flex flex-col gap-3">
                  <h3 className="text-sm font-semibold text-foreground">
                    Elective Slot
                  </h3>
                  <Select
                    value={electiveSlot || "__none__"}
                    onValueChange={(value) =>
                      setElectiveSlot(value === "__none__" ? "" : value)
                    }
                    disabled={isPending}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="None" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">None (regular course)</SelectItem>
                      {availableSlots.map((slot) => (
                        <SelectItem key={slot.siasCode} value={slot.siasCode}>
                          {slot.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </section>
              ) : null}

              {mode === "create" && !electiveSlot ? (
                <section className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="text-sm font-semibold text-foreground">
                      Current Load
                    </h3>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        Add placement
                      </span>
                      <Switch
                        checked={placeInLoad}
                        onCheckedChange={setPlaceInLoad}
                        disabled={isPending}
                        aria-label="Add to current load"
                      />
                    </div>
                  </div>

                  <p className="text-xs text-muted-foreground">
                    {placeInLoad
                      ? "Prerequisites and co-requisites are set on the placement. SIAS sync does not fill them."
                      : "Optional. The course is added to the catalog only unless you place it now."}
                  </p>

                  {placeInLoad ? (
                    <PlacementEntryCard
                      programName={watchedEntries[0]?.programId}
                      control={control}
                      namePrefix="programEntries.0"
                      instructors={instructors}
                      courseOptions={courses}
                      canWrite
                    />
                  ) : null}
                </section>
              ) : null}

              {mode === "edit" ? (
                <section className="flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-sm font-semibold text-foreground">
                        Course Load Placements
                      </h3>
                      {watchedEntries.length > 0 && (
                        <span className="size-4 rounded-full bg-primary/10 text-primary text-xs flex items-center justify-center font-bold font-mono">
                          {watchedEntries.length}
                        </span>
                      )}
                    </div>

                    <ProgramPlacementPicker
                      programPlans={programPlans}
                      selectedIds={watchedEntries.map((e) => e.programId)}
                      onToggle={(programId) => {
                        const index = fields.findIndex((e) => e.programId === programId);
                        if (index !== -1) {
                          remove(index);
                        } else {
                          append({
                            programId,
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

                  <p className="text-xs text-muted-foreground">
                    Prerequisites and co-requisites are set per placement. SIAS
                    sync does not fill them.
                  </p>

                  {fields.length === 0 ? (
                    <div className="flex flex-col items-center justify-center p-8 border border-dashed rounded-xl bg-muted/10 text-center">
                      <p className="text-xs text-muted-foreground">
                        Click “Add Placements” to assign this course to programs.
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {fields.map((row, index) => {
                        const currInfo = programPlans.find((c) => c.id === row.programId);
                        const storedPlacement = course?.programCourses.find(
                          (entry) => entry.programId === row.programId,
                        );
                        const canWrite = canWritePlacement(
                          session?.user?.role,
                          session?.user?.id,
                          storedPlacement,
                        );

                        return (
                          <PlacementEntryCard
                            key={row.id}
                            programName={currInfo?.id}
                            control={control}
                            namePrefix={`programEntries.${index}`}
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
              ) : null}
            </div>

            {form.formState.errors.programEntries && (
              <p className="text-destructive text-xs px-6 py-1">
                {form.formState.errors.programEntries.message}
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
