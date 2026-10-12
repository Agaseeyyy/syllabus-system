"use client";

import { Pencil, UserPlus, LogIn } from "lucide-react";
import type { AdminCourse } from "@/modules/courses/types/curriculum";
import {
  ContextMenuContent,
  ContextMenuItem,
} from "@/shared/components/ui/context-menu";

type CourseContextMenuContentProps = {
  course: AdminCourse;
  onEdit: (course: AdminCourse) => void;
  onAssign?: (course: AdminCourse) => void;
  /** Not-yet-assigned teacher's Join action; opens the self-join confirm. */
  onJoin?: (course: AdminCourse) => void;
  /** The viewer may create/edit course records (PC / ADMIN); otherwise read-only. */
  canEdit?: boolean;
  /** The viewer may rewrite the roster freely (PC / ADMIN); otherwise add-only. */
  canManageRoster?: boolean;
  /** The viewer's user id, used to tell whether they already teach this course. */
  me?: string;
};

/**
 * Row/card context menu shared by the course grid cards and the table rows
 * in course-table. The roster action mirrors the card button: a chair or admin
 * manages directly, a teacher who is not seated joins, and one already seated
 * adds colleagues.
 */
export function CourseContextMenuContent({
  course,
  onEdit,
  onAssign,
  onJoin,
  canEdit = true,
  canManageRoster = true,
  me,
}: CourseContextMenuContentProps) {
  const isAssigned =
    !!me && course.curriculum.some((p) => p.instructors?.some((i) => i.id === me));
  const isSelfJoinAction = !canManageRoster && !isAssigned;

  return (
    <ContextMenuContent className="w-48">
      {canEdit ? (
        <ContextMenuItem onClick={() => onEdit(course)}>
          <Pencil className="size-3.5" />
          <span>Edit Course</span>
        </ContextMenuItem>
      ) : null}
      {course.curriculum.length === 0 ? (
        canManageRoster ? (
          <ContextMenuItem
            disabled
            title="Add course to a curriculum first to assign instructors"
          >
            <UserPlus className="size-3.5" />
            <span>Assign Instructors</span>
          </ContextMenuItem>
        ) : null
      ) : isSelfJoinAction ? (
        onJoin && (
          <ContextMenuItem onClick={() => onJoin(course)}>
            <LogIn className="size-3.5" />
            <span>Join</span>
          </ContextMenuItem>
        )
      ) : (
        onAssign && (
          <ContextMenuItem onClick={() => onAssign(course)}>
            <UserPlus className="size-3.5" />
            <span>{canManageRoster ? "Assign Instructors" : "Add Instructor"}</span>
          </ContextMenuItem>
        )
      )}
    </ContextMenuContent>
  );
}
