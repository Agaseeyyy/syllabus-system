"use client";

import { motion } from "motion/react";
import { Lock, Check } from "lucide-react";

import { SelectableCard } from "@/shared/components/branding/selectable-card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/shared/components/ui/tooltip";
import { cardItem } from "@/shared/utils/animations";
import { cn } from "@/shared/utils/utils";
import type { Course } from "@/modules/syllabus/types/wizard";

export function CourseCard({
  course,
  active,
  onSelectCourse,
}: {
  course: Course;
  active: boolean;
  onSelectCourse: (id: string) => void;
}) {
  const disabled = course.locked || !!course.creationDisabledReason;
  const card = (
    <SelectableCard
      active={active}
      interactive={!disabled}
      title={
        <>
          <span className="mb-1 text-xs font-mono text-muted-foreground block">
            {course.code + ""}
          </span>
          <span className="mb-1 text-sm sm:text-base font-bold leading-snug text-foreground block">
            {course.title}
          </span>
        </>
      }
      description={[course.units, course.classes].filter(Boolean).join(" • ")}
      badge={
        disabled ? (
          <Lock className="size-3.5 sm:size-4 text-muted-foreground/60 shrink-0" />
        ) : active ? (
          <span className="flex items-center gap-1 text-xs font-semibold text-primary shrink-0">
            <Check className="size-3.5 sm:size-4 shrink-0" aria-hidden />
            Selected
          </span>
        ) : undefined
      }
      className={cn(
        "text-left p-3 sm:p-4",
        disabled && "cursor-not-allowed opacity-50",
      )}
      onSelect={!disabled ? () => onSelectCourse(course.id) : undefined}
    />
  );

  return (
    <motion.div key={course.id} variants={cardItem}>
      {course.creationDisabledReason ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <div
              role="button"
              tabIndex={0}
              aria-disabled="true"
              aria-label={`${course.code} ${course.title}: ${course.creationDisabledReason}`}
            >
              {card}
            </div>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={8} className="max-w-64 text-center">
            {course.creationDisabledReason}
          </TooltipContent>
        </Tooltip>
      ) : (
        card
      )}
    </motion.div>
  );
}
