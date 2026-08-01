"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import { saveCourse } from "@/modules/courses/actions/save-course.action";
import type {
  CoursePrerequisiteOption,
  InstructorCourse,
} from "@/modules/courses/types";
import { CourseFormFields } from "@/modules/courses/components/course-form-dialog.fields";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { FormSubmitButton } from "@/shared/components/forms/form-submit-button";
import { cn } from "@/shared/lib/utils";
import {
  hoursByType,
  parsePrerequisiteCourseCodes,
} from "@/shared/utils/course-utils";

type CourseFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  courseOptions: CoursePrerequisiteOption[];
  course?: InstructorCourse;
};

export function CourseFormDialog({
  open,
  onOpenChange,
  mode,
  courseOptions,
  course,
}: CourseFormDialogProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const defaults = useMemo(
    () => hoursByType(course?.classes),
    [course?.classes],
  );

  const [selectedPrerequisiteCodes, setSelectedPrerequisiteCodes] = useState<
    string[]
  >([]);

  const prerequisiteCatalog = useMemo(() => {
    const excludeId = mode === "edit" ? course?.id : undefined;
    return [...courseOptions]
      .filter((row) => row.id !== excludeId)
      .sort((a, b) =>
        a.courseCode.localeCompare(b.courseCode, undefined, {
          sensitivity: "base",
        }),
      );
  }, [courseOptions, mode, course?.id]);

  const prerequisiteMultiOptions = useMemo(
    () =>
      prerequisiteCatalog.map((row) => ({
        id: row.id,
        value: row.courseCode,
        label: `${row.courseCode} — ${row.title}`,
      })),
    [prerequisiteCatalog],
  );

  useEffect(() => {
    if (!open) return;
    setSelectedPrerequisiteCodes([]);
  }, [open]);

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const formData = new FormData(e.currentTarget);
    const raw = {
      courseCode: String(formData.get("courseCode") ?? "").trim(),
      title: String(formData.get("title") ?? "").trim(),
      units: Number(formData.get("units")) || 0,
      lectureHours: Number(formData.get("lectureHours")) || 0,
      labHours: Number(formData.get("labHours")) || 0,
      onlineHours: Number(formData.get("onlineHours")) || 0,
      courseDescription: String(formData.get("courseDescription") ?? "").trim() || undefined,
      prerequisites: String(formData.get("prerequisites") ?? "").trim() || undefined,
    };

    try {
      const result = await saveCourse({
        mode,
        courseId: course?.id,
        payload: {
          ...raw,
          curriculumEntries: [],
        },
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
  }

  const editCourseId = course?.id ?? "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn("sm:max-w-lg")}>
        <DialogHeader>
          <DialogTitle>
            {mode === "create" ? "Add a course" : "Edit course"}
          </DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? "Creates a course and assigns it to you."
              : "Update course details, description, prerequisites, and weekly hours."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          {mode === "edit" ? (
            <input type="hidden" name="courseId" value={editCourseId} />
          ) : null}

          {error && (
            <p className="text-sm text-destructive">{error}</p>
          )}

          <CourseFormFields
            mode={mode}
            course={course}
            prerequisiteCatalog={prerequisiteCatalog}
            prerequisiteMultiOptions={prerequisiteMultiOptions}
            selectedPrerequisiteCodes={selectedPrerequisiteCodes}
            onPrerequisiteChange={setSelectedPrerequisiteCodes}
            defaults={defaults}
            open={open}
          />

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting
                ? (mode === "create" ? "Creating…" : "Saving…")
                : (mode === "create" ? "Create course" : "Save changes")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
