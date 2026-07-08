"use client";

import { Progress } from "@/shared/components/ui/progress";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";

export type SectionProgress = { completed: number; total: number };

export function DraftSyllabusLayoutToolbar({
  activeIndex,
  sections,
  activeSection,
  activeProgress,
  overallProgress,
}: {
  activeIndex: number;
  sections: EditableSyllabusSection[];
  activeSection: EditableSyllabusSection | undefined;
  activeProgress: SectionProgress | undefined;
  overallProgress: number;
}) {
  return (
    <div className="border-b bg-background px-4 py-3">
      <div className="mx-auto flex max-w-5xl flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
              Section {activeIndex + 1} of {Math.max(1, sections.length)}
            </p>
            <h1 className="truncate text-xl font-semibold">
              {activeSection?.label ?? "No editable sections"}
            </h1>
          </div>
          {activeProgress ? (
            <p className="text-sm text-muted-foreground">
              {activeProgress.completed}/{activeProgress.total} fields completed
            </p>
          ) : null}
        </div>
        <Progress value={overallProgress} />
      </div>
    </div>
  );
}
