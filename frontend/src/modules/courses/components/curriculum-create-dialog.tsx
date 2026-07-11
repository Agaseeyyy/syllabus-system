"use client";

import { useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon, Trash2, ChevronDown, ChevronUp } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { cn } from "@/shared/lib/utils";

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
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});

  const { control, reset } = form;
  const { fields, append, remove } = useFieldArray({
    control,
    name: "courses",
  });

  const availableCourses = courses;

  const toggleRowExpand = (id: string) => {
    setExpandedRows((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    const result = await createCurriculumAction({
      name: values.name,
      courses: values.courses,
    });
    if (result.ok) {
      reset({ name: "", courses: [] });
      setExpandedRows({});
      onOpenChange(false);
    } else {
      setError(result.error);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl flex flex-col">
        <DialogHeader>
          <DialogTitle>New Curriculum</DialogTitle>
          <DialogDescription>
            Create a curriculum and map existing courses to it in one step.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={onSubmit} className="flex flex-col gap-5 flex-1 min-h-0">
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

            <div className="flex flex-col gap-3 flex-1 min-h-0">
              <div className="flex items-center justify-between border-b pb-2">
                <span className="text-sm font-semibold text-foreground">Mapped Courses</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={availableCourses.length === 0}
                  onClick={() => append(EMPTY_ENTRY)}
                  className="shadow-sm"
                >
                  <PlusIcon className="mr-1.5 size-4" />
                  Add Course
                </Button>
              </div>

              {availableCourses.length === 0 ? (
                <p className="text-muted-foreground text-xs py-4 text-center">
                  No courses available. Create courses first.
                </p>
              ) : fields.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-8 border border-dashed rounded-xl bg-muted/10 text-center">
                  <p className="text-xs text-muted-foreground">
                    Click “Add Course” to start mapping courses to this curriculum.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-3 max-h-[360px] overflow-y-auto pr-1">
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
                        {/* Compact Header Row */}
                        <div className="flex items-center justify-between border-b border-border/50 pb-2">
                          <span className="text-xs font-mono font-bold text-muted-foreground">
                            Course Entry #{index + 1}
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
                          {/* Course select */}
                          <FormField
                            control={control}
                            name={`courses.${index}.courseId`}
                            render={({ field }) => (
                              <FormItem className="sm:col-span-2">
                                <FormLabel className="text-[11px] font-medium text-muted-foreground">Course</FormLabel>
                                <Select
                                  onValueChange={field.onChange}
                                  value={field.value}
                                >
                                  <FormControl>
                                    <SelectTrigger className="w-full text-xs h-9">
                                      <SelectValue placeholder="Select course..." />
                                    </SelectTrigger>
                                  </FormControl>
                                  <SelectContent>
                                    {availableCourses.map((course) => (
                                      <SelectItem key={course.id} value={course.id}>
                                        {course.courseCode} — {course.title}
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
                            name={`courses.${index}.yearLevel`}
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel className="text-[11px] font-medium text-muted-foreground">Year level</FormLabel>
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
                            name={`courses.${index}.semester`}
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

                        {/* Collapsible details trigger */}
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

                          {/* Expandable Inputs */}
                          {isExpanded && (
                            <div className="flex flex-col gap-3 pt-2 border-t border-border/50 animate-in fade-in duration-200">
                              <FormField
                                control={control}
                                name={`courses.${index}.prerequisites`}
                                render={({ field }) => (
                                  <FormItem>
                                    <FormLabel className="text-[11px] font-medium text-muted-foreground">Prerequisites (optional)</FormLabel>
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
                                name={`courses.${index}.courseDescription`}
                                render={({ field }) => (
                                  <FormItem>
                                    <FormLabel className="text-[11px] font-medium text-muted-foreground">
                                      Course description (optional)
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

            {error ? (
              <p className="text-destructive text-xs">{error}</p>
            ) : null}

            <DialogFooter className="mt-4 gap-2 border-t pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit">Create Curriculum</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
