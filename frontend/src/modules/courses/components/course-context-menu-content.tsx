"use client";

import { Pencil, UserPlus } from "lucide-react";
import type { AdminCourse } from "@/modules/courses/types/program-plan";
import type { ElectiveCourseInfo } from "@/modules/courses/utils/elective";
import { getElectiveAssignBlockedReason } from "@/modules/courses/utils/elective";
import { getSyllabusLockReason } from "@/modules/courses/utils/syllabus-lock";
import {
  ContextMenuContent,
  ContextMenuItem,
} from "@/shared/components/ui/context-menu";

type CourseContextMenuContentProps = {
  course: AdminCourse;
  onEdit: (course: AdminCourse) => void;
  onAssign?: (course: AdminCourse) => void;
  /** The viewer may manage course records and instructor assignments. */
  canEdit?: boolean;
  electiveInfo?: ElectiveCourseInfo;
};

/**
 * Course actions shared by the grid cards and table rows. Only Program Chairs
 * and admins receive the course management controls.
 */
export function CourseContextMenuContent({
  course,
  onEdit,
  onAssign,
  canEdit = true,
  electiveInfo,
}: CourseContextMenuContentProps) {
  const assignBlockedReason =
    getElectiveAssignBlockedReason(electiveInfo) ??
    "Add course to a program first to assign instructors";
  const lockReason = getSyllabusLockReason(course.syllabusLock);

  return (
    <ContextMenuContent className="w-48">
      {canEdit ? (
        <ContextMenuItem
          disabled={Boolean(lockReason)}
          title={lockReason || undefined}
          onClick={() => onEdit(course)}
        >
          <Pencil className="size-3.5" />
          <span>Edit Course</span>
          {lockReason ? (
            <span className="ml-auto text-xs text-muted-foreground">
              Locked
            </span>
          ) : null}
        </ContextMenuItem>
      ) : null}
      {canEdit ? (
        course.programCourses.length === 0 ? (
          <ContextMenuItem disabled title={assignBlockedReason}>
            <UserPlus className="size-3.5" />
            <span>Assign Instructors</span>
          </ContextMenuItem>
        ) : onAssign ? (
          <ContextMenuItem onClick={() => onAssign(course)}>
            <UserPlus className="size-3.5" />
            <span>Assign Instructors</span>
          </ContextMenuItem>
        ) : null
      ) : null}
    </ContextMenuContent>
  );
}
