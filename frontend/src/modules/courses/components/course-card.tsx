"use client";

import { Pencil, UserPlus } from "lucide-react";
import type { AdminCourse } from "@/modules/courses/types/curriculum";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import { Card, CardContent, CardFooter, CardHeader, CardTitle, CardDescription } from "@/shared/components/ui/card";
import { InteractiveCard } from "@/shared/components/feedback/interactive-card";
import { CourseCodeBadge } from "@/shared/components/data-display/status-badge";
import { Separator } from "@/shared/components/ui/separator";
import { cardItem } from "@/shared/utils/animations";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/shared/components/ui/context-menu";

type CourseCardProps = {
  course: AdminCourse;
  onEdit: (course: AdminCourse) => void;
  onAssign?: (course: AdminCourse) => void;
  readOnly?: boolean;
};

export function CourseCard({ course, onEdit, onAssign, readOnly }: CourseCardProps) {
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
      <Card className="h-fit border-t-4 border-t-chart-1 flex flex-col justify-between">
        <CardHeader className="p-4 pb-2 gap-2">
          <CardDescription>
            <CourseCodeBadge code={course.courseCode} color="secondary" />
          </CardDescription>

          <CardTitle className="text-base font-medium truncate cursor-help" title={course.title}>
            {course.title}
          </CardTitle>

          <CardDescription className="text-xs">
            {course.units} {course.units === 1 ? "unit" : "units"}
          </CardDescription>
        </CardHeader>

        {/* Mappings inside Card Body */}
        <CardContent className="px-4 py-3 flex flex-col gap-1.5 border-t border-border/40 bg-muted/5">
          <p className="text-xs font-mono uppercase tracking-wider text-muted-foreground font-semibold">
            Mapped Curricula ({course.curriculum.length})
          </p>
          <div className="flex flex-wrap gap-1">
            {course.curriculum.length === 0 ? (
              <span className="text-muted-foreground text-xs italic">Unmapped</span>
            ) : (
              course.curriculum.slice(0, 3).map((entry) => (
                <Badge
                  key={entry.id}
                  variant="secondary"
                  className="text-xs font-medium py-0 px-1.5 bg-muted/40 border border-border/50 select-none whitespace-nowrap"
                >
                  {entry.curriculum?.name ?? "Curriculum"}
                </Badge>
              ))
            )}
            {course.curriculum.length > 3 && (
              <Badge variant="outline" className="text-xs font-mono py-0 px-1.5 border-dashed">
                +{course.curriculum.length - 3} more
              </Badge>
            )}
          </div>
        </CardContent>

        <Separator />

        {/* Actions Card Footer */}
        {!readOnly && (
          <CardFooter className="gap-2 p-3 bg-muted/15 border-0">
            <Button
              variant="outline"
              size="sm"
              className="flex-1 hover:bg-muted/50 gap-1.5 text-muted-foreground hover:text-foreground h-8 px-3 rounded-lg border border-border"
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
                      variant="outline"
                      size="sm"
                      disabled
                      className="w-full hover:bg-muted/50 gap-1.5 text-muted-foreground hover:text-foreground h-8 px-3 rounded-lg border border-border"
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
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="flex-1 hover:bg-muted/50 gap-1.5 text-muted-foreground hover:text-foreground h-8 px-3 rounded-lg border border-border"
                onClick={() => onAssign?.(course)}
              >
                <UserPlus className="size-3.5" />
                <span className="text-xs font-semibold">Assign</span>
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
    </ContextMenu>
  );
}
