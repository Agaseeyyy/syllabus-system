"use client";

import { CircleCheck, Circle, PenLine } from "lucide-react";
import type { SectionStatus } from "@/modules/syllabus/types/syllabus";

export function CompletionGlyph({ status }: { status: SectionStatus }) {
  if (status === "done") {
    return (
      <CircleCheck
        className="size-3.5 shrink-0 text-green-600 dark:text-green-500"
        aria-hidden
      />
    );
  }
  if (status === "active") {
    return (
      <PenLine
        className="size-3.5 shrink-0 text-amber-600 dark:text-amber-500"
        aria-hidden
      />
    );
  }
  return (
    <Circle
      className="size-3.5 shrink-0 text-muted-foreground/45"
      aria-hidden
    />
  );
}

export function completionLabel(status: SectionStatus): string {
  if (status === "done") return "Completed";
  if (status === "active") return "In progress";
  return "Incomplete";
}
