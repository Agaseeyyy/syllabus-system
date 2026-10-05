"use client";

import { Pencil, UserPlus, LogIn } from "lucide-react";
import type { AdminCourse } from "@/modules/courses/types/curriculum";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import { Card, CardContent, CardFooter, CardHeader, CardTitle, CardDescription } from "@/shared/components/ui/card";
import { InteractiveCard } from "@/shared/components/feedback/interactive-card";
import { CourseCodeBadge, StatusBadge } from "@/shared/components/data-display/status-badge";
import { cardItem } from "@/shared/utils/animations";
import {
  ContextMenu,
  ContextMenuTrigger,
} from "@/shared/components/ui/context-menu";
import { CourseContextMenuContent } from "./course-context-menu-content";
import { ApproveButton } from "./approve-button";

type CourseCardProps = {
  course: AdminCourse;
  onEdit: (course: AdminCourse) => void;
  onAssign?: (course: AdminCourse) => void;
  /** Not-yet-assigned teacher's Join action; opens the self-join confirm. */
  onJoin?: (course: AdminCourse) => void;
  readOnly?: boolean;
  /** PC/ADMIN viewers get an Approve action while the course is pending. */
  canApprove?: boolean;
  /** The viewer may rewrite the roster freely (PC / ADMIN); otherwise add-only. */
  canManageRoster?: boolean;
  /** The viewer's user id, used to tell whether they already teach this course. */
  me?: string;
};

export function CourseCard({
  course,
  onEdit,
  onAssign,
  onJoin,
  readOnly,
  canApprove,
  canManageRoster = true,
  me,
}: CourseCardProps) {
  const isAssigned =
    !!me && course.curriculum.some((p) => p.instructors?.some((i) => i.id === me));
  // A teacher off the roster joins; one already seated adds colleagues. A chair or
  // admin manages the roster directly.
  const isSelfJoinAction = !canManageRoster && !isAssigned;
  const cardNode = (
    <InteractiveCard
      variants={cardItem}
      hoverY={-3}
      hoverScale={1.02}
      hoverBoxShadow="0 8px 24px rgba(0,0,0,0.08)"
      className={!readOnly ? "cursor-pointer select-none" : undefined}
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest("button, a")) return;
        if (!readOnly) onEdit(course);
      }}
    >
      <Card className="h-fit">
        <CardHeader>
          <CardDescription className="flex items-center gap-1.5">
            <CourseCodeBadge code={course.courseCode} color="secondary" />
            {course.status === "PENDING" ? (
              <StatusBadge status="Pending Review" />
            ) : null}
          </CardDescription>

          <CardTitle className="cursor-help" title={course.title}>
            {course.title}
          </CardTitle>

          <CardDescription>
            {course.units} {course.units === 1 ? "unit" : "units"}
          </CardDescription>
        </CardHeader>

        {/* Mappings inside Card Body */}
        <CardContent>
          <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground font-semibold">
            Mapped Curricula ({course.curriculum.length})
          </p>
          <div className="flex flex-wrap gap-1">
            {course.curriculum.length === 0 ? (
              <span className="text-muted-foreground text-xs italic">Unmapped</span>
            ) : (
              course.curriculum.slice(0, 3).map((entry) => (
                <Badge key={entry.id} variant="muted" size="sm">
                  {entry.curriculum?.name ?? "Curriculum"}
                </Badge>
              ))
            )}
            {course.curriculum.length > 3 && (
              <Badge variant="outline" mono size="sm" dashed>
                +{course.curriculum.length - 3} more
              </Badge>
            )}
          </div>
        </CardContent>

        {/* Actions Card Footer */}
        {!readOnly && (
          <CardFooter className="gap-2">
            {canApprove && course.status === "PENDING" ? (
              <ApproveButton kind="course" id={course.id} label={course.courseCode} />
            ) : null}
            <Button
              variant="muted"
              size="sm"
              className="flex-1 h-8"
              onClick={() => onEdit(course)}
            >
              <Pencil className="size-3.5" />
              <span className="text-xs font-semibold">Edit</span>
            </Button>
            {course.curriculum.length === 0 ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="flex-1 inline-flex">
                    <Button
                      variant="muted"
                      size="sm"
                      disabled
                      className="w-full h-8"
                    >
                      <UserPlus className="size-3.5" />
                      <span className="text-xs font-semibold">Assign</span>
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent sideOffset={6}>
                  Add course to a curriculum first to assign instructors
                </TooltipContent>
              </Tooltip>
            ) : isSelfJoinAction ? (
              <Button
                variant="muted"
                size="sm"
                className="flex-1 h-8"
                onClick={() => onJoin?.(course)}
              >
                <LogIn className="size-3.5" />
                <span className="text-xs font-semibold">Join</span>
              </Button>
            ) : (
              <Button
                variant="muted"
                size="sm"
                className="flex-1 h-8"
                onClick={() => onAssign?.(course)}
              >
                <UserPlus className="size-3.5" />
                <span className="text-xs font-semibold">
                  {canManageRoster ? "Assign" : "Add Instructor"}
                </span>
              </Button>
            )}
          </CardFooter>
        )}
      </Card>
    </InteractiveCard>
  );

  if (readOnly) {
    return cardNode;
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        {cardNode}
      </ContextMenuTrigger>
      <CourseContextMenuContent course={course} onEdit={onEdit} onAssign={onAssign} />
    </ContextMenu>
  );
}
