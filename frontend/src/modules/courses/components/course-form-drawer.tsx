"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFieldArray, useForm } from "react-hook-form";
import type { Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, BookOpen, Check, Layers, PlusIcon, Trash2 } from "lucide-react";

import { Alert, AlertDescription } from "@/shared/components/ui/alert";

import type { AdminCourse, CurriculumOption, InstructorOption } from "@/modules/courses/types/curriculum";
import { PlacementDetailsFields } from "@/modules/courses/components/placement-details-fields";
import {
  courseSchema,
  normalizeSemesterValue,
  type CourseFormValues,
} from "@/modules/courses/lib/schemas";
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
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/shared/components/ui/form";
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
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shared/components/ui/tabs";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { cn } from "@/shared/utils/utils";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  course?: AdminCourse;
  curricula: CurriculumOption[];
  instructors?: InstructorOption[];
};

export function CourseFormDrawer({
  open,
  onOpenChange,
  mode,
  course,
  curricula,
  instructors,
}: Props) {
  const router = useRouter();
  const form = useForm<CourseFormValues>({
    resolver: zodResolver(courseSchema) as Resolver<CourseFormValues>,
    defaultValues: {
      courseCode: "",
      title: "",
      units: 3,
      curriculumEntries: [],
    },
  });
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<string>("general");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const { control, reset, handleSubmit, watch } = form;
  const { fields, append, remove } = useFieldArray({
    control,
    name: "curriculumEntries",
  });

  const watchedEntries = watch("curriculumEntries") || [];

  useEffect(() => {
    if (!open) return;
    setEditingIndex(null);
    setActiveTab("general");
    setError(null);
    setSubmitting(false);
    if (mode === "edit" && course) {
      reset({
        courseCode: course.courseCode,
        title: course.title,
        units: course.units,
        curriculumEntries: course.curriculum.map((entry) => ({
          curriculumId: entry.curriculumId,
          yearLevel: entry.yearLevel,
          semester: normalizeSemesterValue(entry.semester),
          courseDescription: entry.courseDescription ?? "",
          prerequisites: entry.prerequisites ?? "",
        })),
      });
    } else {
      reset({
        courseCode: "",
        title: "",
        units: 3,
        curriculumEntries: [],
      });
    }
  }, [open, mode, course, reset]);

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    setSubmitting(true);
    try {
      const result = await saveCourse({
        mode,
        courseId: course?.id,
        payload: values,
      });
      if (result.success) {
        onOpenChange(false);
        router.refresh();
      } else {
        setError(result.errors ?? null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred");
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <Drawer open={open} onOpenChange={onOpenChange} direction="right">
      <DrawerContent className="w-full sm:max-w-xl flex flex-col h-full overflow-hidden">
        <DrawerHeader className="shrink-0 border-b pb-4">
          <DrawerTitle>
            {mode === "create" ? "New Course" : "Edit Course"}
          </DrawerTitle>
          <DrawerDescription>
            Define a course and configure the curricula placements it belongs to.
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
                  <AlertDescription className="text-xs">{error}</AlertDescription>
                </Alert>
              </div>
            )}

            {/* Tabbed Layout for zero-scroll navigation */}
            <Tabs
              value={activeTab}
              onValueChange={setActiveTab}
              className="flex-1 flex flex-col min-h-0"
            >
              {/* Tab Selector Headers */}
              <div className="px-6 py-3 border-b bg-muted/10 shrink-0">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="general" className="text-xs font-semibold gap-1.5">
                    <BookOpen className="size-3.5" />
                    General Info
                  </TabsTrigger>
                  <TabsTrigger value="placements" className="text-xs font-semibold gap-1.5">
                    <Layers className="size-3.5" />
                    Placements
                    {watchedEntries.length > 0 && (
                      <span className="ml-1 size-4 rounded-full bg-primary/10 text-primary text-xs flex items-center justify-center font-bold font-mono">
                        {watchedEntries.length}
                      </span>
                    )}
                  </TabsTrigger>
                </TabsList>
              </div>

              {/* Tab Content 1: General Details */}
              <TabsContent
                value="general"
                className="flex-1 overflow-y-auto px-6 py-4 flex flex-col gap-5 min-h-0 data-[state=inactive]:hidden"
              >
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
              </TabsContent>

              {/* Tab Content 2: Placements Checklist & Grid */}
              <TabsContent
                value="placements"
                className="flex-1 overflow-hidden px-6 py-4 flex flex-col gap-4 min-h-0 data-[state=inactive]:hidden"
              >
                <div className="flex items-center justify-between shrink-0">
                  <FormLabel className="text-sm font-semibold text-foreground">Curriculum Mappings</FormLabel>
                  
                  {/* Curricula Checklist Popover Trigger */}
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="gap-1.5"
                      >
                        <PlusIcon className="size-4" />
                        Add Placements
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[min(300px,calc(100vw-2rem))] p-0" align="end">
                      <Command>
                        <CommandInput placeholder="Search curriculum..." className="h-8 text-xs" />
                        <CommandList className="max-h-[250px] overflow-y-auto">
                          <CommandEmpty className="py-2 text-xs text-center text-muted-foreground">
                            No curricula found
                          </CommandEmpty>
                          <CommandGroup>
                            {curricula.map((c) => {
                              const isSelected = watchedEntries.some((e) => e.curriculumId === c.id);

                              return (
                                <CommandItem
                                  key={c.id}
                                  value={c.name}
                                  onSelect={() => {
                                    if (isSelected) {
                                      const index = fields.findIndex((e) => e.curriculumId === c.id);
                                      if (index !== -1) {
                                        if (editingIndex === index) setEditingIndex(null);
                                        remove(index);
                                      }
                                    } else {
                                      append({
                                        curriculumId: c.id,
                                        yearLevel: [1],
                                        semester: "1st Semester",
                                        courseDescription: "",
                                        prerequisites: "",
                                      });
                                    }
                                  }}
                                  className="text-xs flex items-center cursor-pointer"
                                >
                                  <Check
                                    className={cn(
                                      "mr-2 size-3.5 shrink-0",
                                      isSelected ? "opacity-100" : "opacity-0"
                                    )}
                                  />
                                  <span className="truncate">{c.name}</span>
                                </CommandItem>
                              );
                            })}
                          </CommandGroup>
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                </div>

                {/* Placements Scroll container */}
                <ScrollArea className="flex-1 min-h-0">
                  <div className="pr-3 flex flex-col gap-3">
                    {fields.length === 0 ? (
                      <div className="flex flex-col items-center justify-center p-8 border border-dashed rounded-xl bg-muted/10 text-center">
                        <p className="text-xs text-muted-foreground">
                          Click “Add Placements” to assign this course to curricula.
                        </p>
                      </div>
                    ) : (
                      fields.map((row, index) => {
                        const isExpanded = editingIndex === index;
                        const currInfo = curricula.find((c) => c.id === row.curriculumId);

                        return (
                          <div
                            key={row.id}
                            className={cn(
                              "flex flex-col gap-3 rounded-xl border p-4 bg-muted/10 transition-colors",
                              "hover:bg-muted/15"
                            )}
                          >
                            {/* Compact row header */}
                            <div className="flex items-center justify-between border-b border-border/50 pb-2">
                              <span className="text-xs font-bold text-foreground truncate max-w-[280px]">
                                {currInfo?.name ?? "Curriculum"}
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  if (editingIndex === index) setEditingIndex(null);
                                  remove(index);
                                }}
                                className="size-7 p-0 rounded-lg text-muted-foreground hover:text-destructive"
                              >
                                <Trash2 className="size-4" />
                              </Button>
                            </div>

                            <PlacementDetailsFields
                              control={control}
                              namePrefix={`curriculumEntries.${index}`}
                              expanded={isExpanded}
                              instructors={instructors}
                              onToggle={() =>
                                setEditingIndex(isExpanded ? null : index)
                              }
                            />
                          </div>
                        );
                      })
                    )}
                  </div>
                </ScrollArea>
              </TabsContent>
            </Tabs>

            {/* Validation errors indicator or form actions */}
            {form.formState.errors.curriculumEntries && (
              <p className="text-destructive text-xs px-6 py-1">
                {form.formState.errors.curriculumEntries.message}
              </p>
            )}

            <div className="shrink-0 border-t px-6 py-4 flex items-center justify-end gap-2 bg-muted/10">
              <DrawerClose asChild>
                <Button type="button" variant="outline" disabled={submitting}>
                  Cancel
                </Button>
              </DrawerClose>
              <Button type="submit" disabled={submitting}>
                {submitting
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
