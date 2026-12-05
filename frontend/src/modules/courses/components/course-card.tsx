"use client";

import { Pencil, UserPlus } from "lucide-react";
import type {
  AdminCourse,
  CourseSyllabusActions as CourseSyllabusActionLinks,
} from "@/modules/courses/types/program-plan";
import type { ElectiveCourseInfo } from "@/modules/courses/utils/elective";
import { getElectiveAssignBlockedReason } from "@/modules/courses/utils/elective";
import { getSyllabusLockReason } from "@/modules/courses/utils/syllabus-lock";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import { Card, CardContent, CardFooter, CardHeader, CardTitle, CardDescription } from "@/shared/components/ui/card";
import { InteractiveCard } from "@/shared/components/feedback/interactive-card";
import { CourseCodeBadge } from "@/shared/components/data-display/status-badge";
import { cardItem } from "@/shared/utils/animations";
import {
  ContextMenu,
  ContextMenuTrigger,
} from "@/shared/components/ui/context-menu";
import { CourseContextMenuContent } from "./course-context-menu-content";
import { CourseSyllabusActions } from "./course-syllabus-actions";
import { ElectiveBadge, ElectiveLoadStatus } from "./course-elective-badges";

type CourseCardProps = {
  course: AdminCourse;
  onEdit: (course: AdminCourse) => void;
  onAssign?: (course: AdminCourse) => void;
  readOnly?: boolean;
  /** The viewer may manage course records and instructor assignments. */
  canEdit?: boolean;
  syllabusActions?: CourseSyllabusActionLinks;
  electiveInfo?: ElectiveCourseInfo;
};

export function CourseCard({
  course,
  onEdit,
  onAssign,
  readOnly,
  canEdit = true,
  syllabusActions,
  electiveInfo,
}: CourseCardProps) {
  // Clicking the card body opens the edit drawer, so it is a pointer only for
  // viewers who can edit and the course is not locked by a syllabus.
  const lockReason = getSyllabusLockReason(course.syllabusLock);
  const canEditCourse = !readOnly && canEdit && !lockReason;
  const hasSyllabusActions = Boolean(syllabusActions?.createHref || syllabusActions?.viewHref);
  const hasActions = canEdit || hasSyllabusActions;
  const assignBlockedReason =
    getElectiveAssignBlockedReason(electiveInfo) ??
    "Add course to a program first to assign instructors";
  const cardNode = (
    <InteractiveCard
      variants={cardItem}
      hoverY={-3}
      hoverScale={1.02}
      hoverBoxShadow="0 8px 24px rgba(0,0,0,0.08)"
      className={canEditCourse ? "cursor-pointer select-none" : undefined}
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest("button, a")) return;
        if (canEditCourse) onEdit(course);
      }}
    >
      <Card className="h-fit">
        <CardHeader>
          <CardDescription>
            <div className="flex items-center gap-1.5">
              <CourseCodeBadge code={course.courseCode} color="secondary" />
              {electiveInfo ? <ElectiveBadge /> : null}
            </div>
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
            Current load ({course.programCourses.length})
          </p>
          <div className="flex flex-wrap gap-1">
            {course.programCourses.length === 0 &&
            (!electiveInfo || electiveInfo.isMappedTarget) ? (
              <span className="text-muted-foreground text-xs italic">Not placed</span>
            ) : (
              course.programCourses.slice(0, 3).map((entry) => (
                <Badge key={entry.id} variant="muted" size="sm">
                  {entry.programId}
                </Badge>
              ))
            )}
            {course.programCourses.length > 3 && (
              <Badge variant="outline" mono size="sm" dashed>
                +{course.programCourses.length - 3} more
              </Badge>
            )}
            <ElectiveLoadStatus info={electiveInfo} />
          </div>
        </CardContent>

        {/* Actions Card Footer */}
        {!readOnly && hasActions && (
          <CardFooter>
            <div className="flex w-full gap-2">
              {canEdit ? (
                <>
                  {lockReason ? (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="flex-1 inline-flex">
                          <Button
                            variant="muted"
                            size="sm"
                            disabled
                            aria-label={lockReason}
                            className="h-8 w-full"
                          >
                            <Pencil className="size-3.5" />
                            <span className="text-xs font-semibold">Edit</span>
                          </Button>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent sideOffset={6}>
                        {lockReason}
                      </TooltipContent>
                    </Tooltip>
                  ) : (
                    <Button
                      variant="muted"
                      size="sm"
                      className="h-8 flex-1"
                      onClick={() => onEdit(course)}
                    >
                      <Pencil className="size-3.5" />
                      <span className="text-xs font-semibold">Edit</span>
                    </Button>
                  )}
                  {course.programCourses.length === 0 ? (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="flex-1 inline-flex">
                          <Button
                            variant="muted"
                            size="sm"
                            disabled
                            aria-label={assignBlockedReason}
                            className="h-8 w-full"
                          >
                            <UserPlus className="size-3.5" />
                            <span className="text-xs font-semibold">Assign</span>
                          </Button>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent sideOffset={6}>
                        {assignBlockedReason}
                      </TooltipContent>
                    </Tooltip>
                  ) : (
                    <Button
                      variant="muted"
                      size="sm"
                      className="h-8 flex-1"
                      onClick={() => onAssign?.(course)}
                    >
                      <UserPlus className="size-3.5" />
                      <span className="text-xs font-semibold">Assign</span>
                    </Button>
                  )}
                </>
              ) : (
                <CourseSyllabusActions actions={syllabusActions} />
              )}
            </div>
          </CardFooter>
        )}
      </Card>
    </InteractiveCard>
  );

  if (readOnly || !canEdit) {
    return cardNode;
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        {cardNode}
      </ContextMenuTrigger>
      <CourseContextMenuContent
        course={course}
        onEdit={onEdit}
        onAssign={onAssign}
        canEdit={canEdit}
        electiveInfo={electiveInfo}
      />
    </ContextMenu>
  );
}
