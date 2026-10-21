"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronsUpDown, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/shared/components/ui/command";
import { Field, FieldGroup, FieldLabel } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import { Textarea } from "@/shared/components/ui/textarea";
import { cn } from "@/shared/utils/utils";
import { saveCourseOutcomeCatalog } from "../actions/save-standards.action";
import type {
  CourseOption,
  CourseOutcomeCatalog,
  CourseOutcomeItem,
} from "../types/standards";

type CourseOutcomeStandardsEditorProps = {
  programId: string;
  courses: CourseOption[];
  catalogs: CourseOutcomeCatalog[];
  canEdit: boolean;
};

export function CourseOutcomeStandardsEditor({
  programId,
  courses,
  catalogs,
  canEdit,
}: CourseOutcomeStandardsEditorProps) {
  const [courseId, setCourseId] = useState("");
  const [items, setItems] = useState<CourseOutcomeItem[]>([]);
  const [revision, setRevision] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const selectedCourse = courses.find((course) => course.id === courseId);
  const normalizedCodes = items.map((item) => item.code.trim().toLowerCase());
  const hasDuplicateCodes = new Set(normalizedCodes).size !== normalizedCodes.length;
  const hasBlankItem = items.some((item) => !item.code.trim() || !item.text.trim());

  function selectCourse(nextCourseId: string) {
    const catalog = catalogs.find((entry) => entry.courseId === nextCourseId);
    setCourseId(nextCourseId);
    setItems(catalog?.items ?? []);
    setRevision(catalog?.revision ?? 0);
    setPickerOpen(false);
  }

  function updateItem(id: string, change: Partial<CourseOutcomeItem>) {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, ...change } : item)),
    );
  }

  function save() {
    if (!courseId) return;
    startTransition(async () => {
      const result = await saveCourseOutcomeCatalog({ programId, courseId, items, revision });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Saved course outcomes for ${selectedCourse?.courseCode ?? "the course"}.`);
      router.refresh();
    });
  }

  if (!courses.length) {
    return (
      <section className="flex flex-col gap-2">
        <h3 className="font-medium">Course outcomes</h3>
        <p className="text-sm text-muted-foreground">
          No courses are placed in this program&apos;s curricula yet.
        </p>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-5" aria-label="Course outcome catalog">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-medium">Course outcomes</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Instructors can select these outcomes in a syllabus draft. Selecting replaces the
            draft&apos;s Course Outcomes section and renumbers the rows.
          </p>
        </div>
        {courseId && <Badge variant="outline">Revision {revision}</Badge>}
      </div>

      <Field>
        <FieldLabel>Course</FieldLabel>
        <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" role="combobox" className="justify-between">
              {selectedCourse
                ? `${selectedCourse.courseCode} - ${selectedCourse.title}`
                : "Select a course"}
              <ChevronsUpDown data-icon="inline-end" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-(--width-picker-wide)" align="start">
            <Command>
              <CommandInput placeholder="Search course code or title..." />
              <CommandList>
                <CommandEmpty>No courses found.</CommandEmpty>
                <CommandGroup>
                  {courses.map((course) => (
                    <CommandItem
                      key={course.id}
                      value={`${course.courseCode} ${course.title}`}
                      onSelect={() => selectCourse(course.id)}
                    >
                      <Check className={cn("size-4", course.id === courseId ? "opacity-100" : "opacity-0")} />
                      <span className="font-mono font-medium">{course.courseCode}</span>
                      <span className="truncate">{course.title}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </Field>

      {courseId && (
        <>
          <FieldGroup>
            {items.map((item, index) => (
              <div key={item.id} className="grid items-start gap-3 sm:grid-cols-6">
                <Field>
                  <FieldLabel htmlFor={`course-outcome-code-${item.id}`}>Code</FieldLabel>
                  <Input
                    id={`course-outcome-code-${item.id}`}
                    maxLength={50}
                    value={item.code}
                    disabled={!canEdit || pending}
                    onChange={(event) => updateItem(item.id, { code: event.target.value })}
                  />
                </Field>
                <Field className="sm:col-span-4">
                  <FieldLabel htmlFor={`course-outcome-text-${item.id}`}>
                    Outcome {index + 1}
                  </FieldLabel>
                  <Textarea
                    id={`course-outcome-text-${item.id}`}
                    rows={2}
                    value={item.text}
                    disabled={!canEdit || pending}
                    onChange={(event) => updateItem(item.id, { text: event.target.value })}
                  />
                </Field>
                {canEdit && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="sm:mt-6"
                    aria-label={`Remove ${item.code || `outcome ${index + 1}`}`}
                    disabled={pending}
                    onClick={() => setItems((current) => current.filter((entry) => entry.id !== item.id))}
                  >
                    <Trash2 data-icon="icon-only" />
                  </Button>
                )}
              </div>
            ))}
          </FieldGroup>
          {hasDuplicateCodes && (
            <p className="text-sm text-destructive">Each outcome code must be unique.</p>
          )}
          {canEdit && (
            <div className="flex flex-wrap justify-between gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() =>
                  setItems((current) => [
                    ...current,
                    { id: crypto.randomUUID(), code: `CO${current.length + 1}`, text: "" },
                  ])
                }
              >
                <Plus data-icon="inline-start" />
                Add course outcome
              </Button>
              <Button disabled={pending || hasBlankItem || hasDuplicateCodes} onClick={save}>
                {pending ? "Saving…" : "Save course outcomes"}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
