"use client";

import { AlertTriangle } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import type { AiClarification, SelectedBookOverrideTarget } from "@/modules/syllabus/types/ai";

type SelectedBookOverrideCardProps = {
  question: AiClarification;
  resolvedKeys?: string[];
  onAnswer: (option: "exclude" | "move_to_additional" | "include_anyway", target: SelectedBookOverrideTarget) => void;
};

function targetKey(target: SelectedBookOverrideTarget): string {
  return `${target.rowIndex}|${[...target.bookIds].sort().join("|")}`;
}

/**
 * §151 — compact per-week follow-up for an exclusive full/auto run. A single
 * consolidated question carries the rows where a selected book was actually
 * reviewed and found unsupported. Nothing is inline in the editor table, no
 * modal, and no whole-book "include for all weeks" action exists: every button
 * addresses exactly one (row, book set) target from the backend question.
 */
export function SelectedBookOverrideCard({ question, resolvedKeys = [], onAnswer }: SelectedBookOverrideCardProps) {
  if (question.kind !== "unsupported_selection" || !Array.isArray(question.targets)) return null;
  const answered = new Set((question.answers ?? []).map(answer => targetKey({ ...answer, week: "", titles: {} })));
  const targets = question.targets.filter(target =>
    !resolvedKeys.includes(targetKey(target)) && !answered.has(targetKey(target)));
  if (!targets.length) return null;

  return (
    <section
      className="rounded-xl border border-primary/40 bg-primary/5 p-3 shadow-sm"
      aria-label="Unsupported selected books"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground">Unsupported selected books</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Reviewed for these weeks but not supported. Choose an action for each week.
          </p>
          <div className="mt-2 max-h-48 space-y-2 overflow-y-auto pr-1">
            {targets.map(target => {
              const titles = target.bookIds.map(id => target.titles?.[id] ?? id);
              return (
                <div key={targetKey(target)} className="rounded-md border border-primary/20 bg-background/60 p-2">
                  <p className="text-xs leading-relaxed">
                    <span className="font-medium text-foreground">{target.week || `Row ${target.rowIndex + 1}`}</span>
                    <span className="text-muted-foreground">{` · ${titles.join(", ")} · not supported`}</span>
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="soft-destructive"
                      onClick={() => onAnswer("include_anyway", target)}
                    >
                      <AlertTriangle className="size-3.5" aria-hidden />
                      Add as reference
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => onAnswer("move_to_additional", target)}
                    >
                      Move to additional
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => onAnswer("exclude", target)}
                    >
                      Don&apos;t include
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Add as reference is an explicit instructor override. It is marked in the proposal and events, never as verified evidence.
          </p>
        </div>
      </div>
    </section>
  );
}
