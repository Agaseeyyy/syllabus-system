"use client";

import { useEffect, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Trash2, PlusIcon, ChevronDown, ChevronUp } from "lucide-react";
import { z } from "zod";

import type { AdminCourse, CurriculumOption } from "@/modules/courses/types/curriculum";
import { saveCourse } from "@/modules/courses/actions/save-course";
import { Button } from "@/shared/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/shared/components/ui/drawer";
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
import { cn } from "@/shared/lib/utils";

const curriculumEntrySchema = z.object({
  curriculumId: z.string().min(1, "Select a curriculum"),
  yearLevel: z
    .array(z.number().int().min(1).max(6))
    .min(1, "At least one year"),
  semester: z.string().min(1, "Semester is required"),
  courseDescription: z.string().optional().nullable(),
  prerequisites: z.string().optional().nullable(),
});

const courseSchema = z.object({
  courseCode: z.string().min(1, "Course code is required"),
  title: z.string().min(1, "Title is required"),
  units: z.coerce.number().int().min(1, "Units must be at least 1"),
  curriculumEntries: z
    .array(curriculumEntrySchema)
    .min(1, "At least one curriculum entry is required"),
});

type CourseFormValues = z.infer<typeof courseSchema>;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  course?: AdminCourse;
  curricula: CurriculumOption[];
};

export function CourseFormDrawer({
  open,
  onOpenChange,
  mode,
  course,
  curricula,
}: Props) {
  const form = useForm<CourseFormValues>({
    resolver: zodResolver(courseSchema as any) as any,
    defaultValues: {
      courseCode: "",
      title: "",
      units: 3,
      curriculumEntries: [],
    },
  });
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});

  const { control, reset, handleSubmit } = form;
  const { fields, append, remove } = useFieldArray({
    control,
    name: "curriculumEntries",
  });

  useEffect(() => {
    if (!open) return;
    setExpandedRows({});
    if (mode === "edit" && course) {
      reset({
        courseCode: course.courseCode,
        title: course.title,
        units: course.units,
        curriculumEntries: course.curriculum.map((entry) => ({
          curriculumId: entry.curriculumId,
          yearLevel: entry.yearLevel,
          semester: entry.semester,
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

  const toggleRowExpand = (id: string) => {
    setExpandedRows((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const onSubmit = handleSubmit(async (values) => {
    const result = await saveCourse({
      mode,
      courseId: course?.id,
      payload: values,
    });
    if (result.ok) {
      onOpenChange(false);
    }
  });

  return (
    <Drawer open={open} onOpenChange={onOpenChange} direction="right">
      <DrawerContent className="w-full sm:max-w-xl flex flex-col h-full">
        <DrawerHeader className="shrink-0 border-b pb-4">
          <DrawerTitle>
            {mode === "create" ? "New Course" : "Edit Course"}
          </DrawerTitle>
          <DrawerDescription>
            Define a course and the curricula/year/semester placements it belongs to.
          </DrawerDescription>
        </DrawerHeader>

        <Form {...form}>
          <form
            onSubmit={onSubmit}
            className="flex-1 overflow-y-auto px-6 py-4 flex flex-col gap-5 min-h-0"
          >
            {/* Course general info */}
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

            {/* Curriculum entry placements mapping */}
            <div className="flex flex-col gap-3 flex-1 min-h-0 pt-4 border-t">
              <div className="flex items-center justify-between">
                <FormLabel className="text-sm font-semibold text-foreground">Curriculum Placements</FormLabel>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    append({
                      curriculumId: curricula[0]?.id ?? "",
                      yearLevel: [1],
                      semester: "1st",
                      courseDescription: "",
                      prerequisites: "",
                    })
                  }
                  className="shadow-sm"
                >
                  <PlusIcon className="mr-1.5 size-4" />
                  Add Placement
                </Button>
              </div>

              {fields.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-8 border border-dashed rounded-xl bg-muted/10 text-center">
                  <p className="text-xs text-muted-foreground">
                    Click “Add Placement” to assign this course to a curriculum.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-3 max-h-[300px] overflow-y-auto pr-1">
                  {fields.map((row, index) => {
                    const isExpanded = !!expandedRows[row.id];

                    return (
                      <div
                        key={row.id}
                        className={cn(
                          "flex flex-col gap-3 rounded-xl border p-4 bg-muted/10 transition-colors",
                          "hover:bg-muted/15"
                        )}
                      >
                        {/* Compact header row */}
                        <div className="flex items-center justify-between border-b border-border/50 pb-2">
                          <span className="text-xs font-mono font-bold text-muted-foreground">
                            Placement #{index + 1}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => remove(index)}
                            className="size-7 p-0 rounded-lg text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>

                        {/* Inline Form Grid (3 columns) */}
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                          {/* Curriculum Select */}
                          <FormField
                            control={control}
                            name={`curriculumEntries.${index}.curriculumId`}
                            render={({ field }) => (
                              <FormItem className="sm:col-span-2">
                                <FormLabel className="text-[11px] font-medium text-muted-foreground">Curriculum</FormLabel>
                                <Select
                                  onValueChange={field.onChange}
                                  value={field.value}
                                >
                                  <FormControl>
                                    <SelectTrigger className="w-full text-xs h-9">
                                      <SelectValue placeholder="Select curriculum" />
                                    </SelectTrigger>
                                  </FormControl>
                                  <SelectContent>
                                    {curricula.map((c) => (
                                      <SelectItem key={c.id} value={c.id}>
                                        {c.name}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                                <FormMessage />
                              </FormItem>
                            )}
                          />

                          {/* Year Levels */}
                          <FormField
                            control={control}
                            name={`curriculumEntries.${index}.yearLevel`}
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel className="text-[11px] font-medium text-muted-foreground">Year Levels</FormLabel>
                                <FormControl>
                                  <Input
                                    placeholder="e.g. 1"
                                    value={field.value?.join(",") ?? ""}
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

                          {/* Semester */}
                          <FormField
                            control={control}
                            name={`curriculumEntries.${index}.semester`}
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel className="text-[11px] font-medium text-muted-foreground">Semester</FormLabel>
                                <Select
                                  onValueChange={field.onChange}
                                  value={field.value}
                                >
                                  <FormControl>
                                    <SelectTrigger className="w-full text-xs h-9">
                                      <SelectValue placeholder="Select semester" />
                                    </SelectTrigger>
                                  </FormControl>
                                  <SelectContent>
                                    <SelectItem value="1st">1st Semester</SelectItem>
                                    <SelectItem value="2nd">2nd Semester</SelectItem>
                                    <SelectItem value="Summer">Summer</SelectItem>
                                  </SelectContent>
                                </Select>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        </div>

                        {/* Collapsible trigger */}
                        <div className="flex flex-col gap-3 mt-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => toggleRowExpand(row.id)}
                            className="w-fit text-xs text-muted-foreground hover:text-foreground h-8 px-2 rounded-lg gap-1 border border-transparent hover:border-border"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="size-3.5" />
                                <span>Hide Details</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown className="size-3.5" />
                                <span>Add Prerequisites & Description</span>
                              </>
                            )}
                          </Button>

                          {/* Expanded Fields */}
                          {isExpanded && (
                            <div className="flex flex-col gap-3 pt-2 border-t border-border/50 animate-in fade-in duration-200">
                              <FormField
                                control={control}
                                name={`curriculumEntries.${index}.prerequisites`}
                                render={({ field }) => (
                                  <FormItem>
                                    <FormLabel className="text-[11px] font-medium text-muted-foreground">Prerequisites (this curriculum)</FormLabel>
                                    <FormControl>
                                      <Input
                                        placeholder="e.g. CS 100"
                                        {...field}
                                        value={field.value ?? ""}
                                        className="text-xs h-9"
                                      />
                                    </FormControl>
                                    <FormMessage />
                                  </FormItem>
                                )}
                              />

                              <FormField
                                control={control}
                                name={`curriculumEntries.${index}.courseDescription`}
                                render={({ field }) => (
                                  <FormItem>
                                    <FormLabel className="text-[11px] font-medium text-muted-foreground">
                                      Course Description (this curriculum)
                                    </FormLabel>
                                    <FormControl>
                                      <Textarea
                                        rows={2}
                                        {...field}
                                        value={field.value ?? ""}
                                        className="text-xs min-h-[60px]"
                                      />
                                    </FormControl>
                                    <FormMessage />
                                  </FormItem>
                                )}
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="shrink-0 border-t pt-4 mt-auto flex items-center justify-end gap-2">
              <DrawerClose asChild>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </DrawerClose>
              <Button type="submit">
                {mode === "create" ? "Create Course" : "Save Changes"}
              </Button>
            </div>
          </form>
        </Form>
      </DrawerContent>
    </Drawer>
  );
}
