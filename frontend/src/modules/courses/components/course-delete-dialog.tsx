"use client";

import { useActionState } from "react";

import {
  deleteCourseByIdAction,
  type DeleteCourseState,
} from "@/modules/courses/actions/courses.action";
import type { InstructorCourse } from "@/modules/courses/types";
import { ConfirmDeleteDialog } from "@/shared/components/feedback/confirm-delete-dialog";
import { useActionFeedback } from "@/shared/hooks/use-action-feedback";

interface CourseDeleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  course: InstructorCourse | null;
  onDeleted: () => void;
}

export function CourseDeleteDialog({
  open,
  onOpenChange,
  course,
  onDeleted,
}: CourseDeleteDialogProps) {
  const [deleteState, deleteAction] = useActionState(
    deleteCourseByIdAction.bind(null, course?.id ?? ""),
    undefined as DeleteCourseState,
  );

  useActionFeedback({
    state: deleteState,
    successMessage: "Course deleted.",
    errorMessage: "Could not delete course.",
    onSuccess: () => {
      onOpenChange(false);
      onDeleted();
    },
  });

  if (!course) return null;

  return (
    <ConfirmDeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Delete course?"
      description={
        <>
          This will remove{" "}
          <span className="font-medium text-foreground">
            {course.courseCode}
          </span>{" "}
          ({course.title}) from your courses. Syllabi that use it may
          be affected.
        </>
      }
      confirmText="Delete"
      pendingText="Deleting…"
      formAction={deleteAction}
    />
  );
}
