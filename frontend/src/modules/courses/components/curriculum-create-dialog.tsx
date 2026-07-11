"use client";

import { useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, Trash2 } from "lucide-react";
import { z } from "zod";

import { createCurriculumAction } from "@/modules/courses/actions/curriculum-actions";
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
};

const EMPTY_ENTRY: Values["courses"][number] = {
  courseId: "",
  yearLevel: [1],
  semester: "1st",
  courseDescription: "",
  prerequisites: "",
};

export function CurriculumCreateDialog({
  open,
  onOpenChange,
  courses = [],
}: Props) {
  const form = useForm<Values>({
    resolver: zodResolver(schema as any) as any,
    defaultValues: { name: "", courses: [] },
  });
  const [error, setError] = useState<string | null>(null);

  const { control, reset } = form;
  const { fields, append, remove } = useFieldArray({
    control,
    name: "courses",
  });

  const availableCourses = courses;

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    const result = await createCurriculumAction({
      name: values.name,
      courses: values.courses,
    });
    if (result.ok) {
      reset({ name: "", courses: [] });
      onOpenChange(false);
    } else {
      setError(result.error);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New Curriculum</DialogTitle>
          <DialogDescription>
            Create a curriculum and map existing courses to it in one step.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <FormField
              control={control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Curriculum name</FormLabel>
                  <FormControl>
                    <Input placeholder="BSCS 2024 Curriculum" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <FormLabel>Courses in this curriculum</FormLabel>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={availableCourses.length === 0}
                  onClick={() => append(EMPTY_ENTRY)}
                >
                  <PlusIcon className="mr-1 size-4" />
                  Add course
                </Button>
              </div>

              {availableCourses.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  No courses available. Create courses first.
                </p>
              ) : fields.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  Click “Add course” to start mapping courses to this curriculum.
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {fields.map((row, index) => (
                    <div
                      key={row.id}
                      className="space-y-3 rounded-md border p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-medium">
                          Course {index + 1}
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
                        name={`courses.${index}.courseId`}
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Course</FormLabel>
                            <FormControl>
                              <select
                                className="border-input bg-background w-full rounded-md border px-3 py-2 text-sm"
                                {...field}
                              >
                                <option value="">Select…</option>
                                {availableCourses.map((course) => (
                                  <option key={course.id} value={course.id}>
                                    {course.courseCode} — {course.title}
                                  </option>
                                ))}
                              </select>
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <div className="grid grid-cols-2 gap-3">
                        <FormField
                          control={control}
                          name={`courses.${index}.yearLevel`}
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Year levels</FormLabel>
                              <FormControl>
                                <Input
                                  placeholder="1,2"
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
                          name={`courses.${index}.semester`}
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
                        name={`courses.${index}.prerequisites`}
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Prerequisites (optional)</FormLabel>
                            <FormControl>
                              <Input
                                placeholder="e.g. CS 100"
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
                        name={`courses.${index}.courseDescription`}
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>
                              Course description (optional)
                            </FormLabel>
                            <FormControl>
                              <Textarea
                                rows={2}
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
              )}
            </div>

            {error ? (
              <p className="text-destructive text-sm">{error}</p>
            ) : null}

            <DialogFooter>
              <Button type="submit">Create curriculum</Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
