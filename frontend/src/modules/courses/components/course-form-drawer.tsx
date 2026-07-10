"use client";

import { useEffect } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Trash2 } from "lucide-react";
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

  const { control, reset, handleSubmit } = form;
  const { fields, append, remove } = useFieldArray({
    control,
    name: "curriculumEntries",
  });

  useEffect(() => {
    if (!open) return;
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
      <DrawerContent className="w-full sm:max-w-xl">
        <DrawerHeader>
          <DrawerTitle>
            {mode === "create" ? "New Course" : "Edit Course"}
          </DrawerTitle>
          <DrawerDescription>
            Define a course and the curricula/year/semester placements it
            belongs to.
          </DrawerDescription>
        </DrawerHeader>

        <Form {...form}>
          <form
            onSubmit={onSubmit}
            className="flex flex-col gap-4 overflow-y-auto px-4 pb-4"
          >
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

            <div>
              <div className="mb-2 flex items-center justify-between">
                <FormLabel>Curriculum Entries</FormLabel>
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
                >
                  + Add entry
                </Button>
              </div>
              <div className="flex flex-col gap-3">
                {fields.map((row, index) => (
                  <div
                    key={row.id}
                    className="space-y-2 rounded-md border p-3"
                  >
                    <div className="flex justify-between">
                      <span className="text-sm font-medium">
                        Entry {index + 1}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => remove(index)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                    <FormField
                      control={control}
                      name={`curriculumEntries.${index}.curriculumId`}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Curriculum</FormLabel>
                          <FormControl>
                            <select
                              className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                              {...field}
                            >
                              <option value="">Select…</option>
                              {curricula.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <FormField
                        control={control}
                        name={`curriculumEntries.${index}.yearLevel`}
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Year Levels</FormLabel>
                            <FormControl>
                              <Input
                                placeholder="1,2,3"
                                value={field.value?.join(",") ?? ""}
                                onChange={(e) =>
                                  field.onChange(
                                    e.target.value
                                      .split(",")
                                      .map((v) => Number(v.trim()))
                                      .filter((n) => !Number.isNaN(n)),
                                  )
                                }
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={control}
                        name={`curriculumEntries.${index}.semester`}
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Semester</FormLabel>
                            <FormControl>
                              <select
                                className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                                {...field}
                              >
                                <option value="">Select…</option>
                                <option value="1st">1st</option>
                                <option value="2nd">2nd</option>
                                <option value="Summer">Summer</option>
                              </select>
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                    <FormField
                      control={control}
                      name={`curriculumEntries.${index}.prerequisites`}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Prerequisites (this curriculum)</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="e.g. CS 100, MATH 21"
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
                      name={`curriculumEntries.${index}.courseDescription`}
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Course Description (this curriculum)</FormLabel>
                          <FormControl>
                            <Textarea
                              rows={3}
                              {...field}
                              value={field.value ?? ""}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                ))}
              </div>
            </div>

            <DrawerFooter>
              <Button type="submit">
                {mode === "create" ? "Create course" : "Save changes"}
              </Button>
              <DrawerClose asChild>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </DrawerClose>
            </DrawerFooter>
          </form>
        </Form>
      </DrawerContent>
    </Drawer>
  );
}
