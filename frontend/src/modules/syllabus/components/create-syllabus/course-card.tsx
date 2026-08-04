"use client";

import { motion } from "motion/react";
import { Lock, Check } from "lucide-react";

import { SelectableCard } from "@/shared/components/branding/selectable-card";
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
  return (
    <motion.div key={course.id} variants={cardItem}>
      <SelectableCard
        active={active}
        interactive={!course.locked}
        title={
          <>
            <span className="mb-2 text-xs font-mono text-muted-foreground block">
              {course.code + ""}
            </span>
            <span className="mb-2 text-base font-bold leading-snug text-foreground">
              {course.title}
            </span>
          </>
        }
        description={[course.units, course.classes].filter(Boolean).join(" • ")}
        badge={
          course.locked ? (
            <Lock className="size-4 text-muted-foreground/60" />
          ) : active ? (
            <span className="flex items-center gap-1 text-xs font-semibold text-primary">
              <Check className="size-4 shrink-0" aria-hidden />
              Selected
            </span>
          ) : undefined
        }
        className={cn(
          "text-left",
          course.locked && "cursor-not-allowed opacity-50",
        )}
        onSelect={!course.locked ? () => onSelectCourse(course.id) : undefined}
      />
    </motion.div>
  );
}
