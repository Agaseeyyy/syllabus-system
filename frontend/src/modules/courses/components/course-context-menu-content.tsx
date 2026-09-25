"use client";

import { Pencil, UserPlus } from "lucide-react";
import type { AdminCourse } from "@/modules/courses/types/curriculum";
import {
  ContextMenuContent,
  ContextMenuItem,
} from "@/shared/components/ui/context-menu";

type CourseContextMenuContentProps = {
  course: AdminCourse;
  onEdit: (course: AdminCourse) => void;
  onAssign?: (course: AdminCourse) => void;
};

/**
 * Row/card context menu shared by the course grid cards and the table rows
 * in course-table.
 */
export function CourseContextMenuContent({
  course,
  onEdit,
  onAssign,
}: CourseContextMenuContentProps) {
  return (
    <ContextMenuContent className="w-48">
      <ContextMenuItem onClick={() => onEdit(course)}>
        <Pencil className="size-3.5" />
        <span>Edit Course</span>
      </ContextMenuItem>
      {onAssign && (
        course.curriculum.length > 0 ? (
          <ContextMenuItem onClick={() => onAssign(course)}>
            <UserPlus className="size-3.5" />
            <span>Assign Instructors</span>
          </ContextMenuItem>
        ) : (
          <ContextMenuItem
            disabled
            title="Add course to a curriculum first to assign instructors"
            className="opacity-50"
          >
            <UserPlus className="size-3.5" />
            <span>Assign Instructors</span>
          </ContextMenuItem>
        )
      )}
    </ContextMenuContent>
  );
}
