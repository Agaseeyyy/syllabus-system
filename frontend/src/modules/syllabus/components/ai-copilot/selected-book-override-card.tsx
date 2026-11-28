"use client";

import { useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight } from "lucide-react";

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

function targetLabel(target: SelectedBookOverrideTarget): string {
  return target.week || `Row ${target.rowIndex + 1}`;
}

/**
 * §151 — compact per-week follow-up for an exclusive full/auto run. A single
 * consolidated question carries the rows where a selected book was actually
 * reviewed and found unsupported. Nothing is inline in the editor table, no
 * modal, and no whole-book "include for all weeks" action exists: every button
 * addresses exactly one (row, book set) target from the backend question.
 *
 * One target is shown at a time. The numbered pager keeps the card compact
 * when a run flags many weeks; no scrolling and no explanatory copy.
 */
export function SelectedBookOverrideCard({ question, resolvedKeys = [], onAnswer }: SelectedBookOverrideCardProps) {
  const [pageIndex, setPageIndex] = useState(0);
  if (question.kind !== "unsupported_selection" || !Array.isArray(question.targets)) return null;
  const answered = new Set((question.answers ?? []).map(answer => targetKey({ ...answer, week: "", titles: {} })));
  const targets = question.targets.filter(target =>
    !resolvedKeys.includes(targetKey(target)) && !answered.has(targetKey(target)));
  if (!targets.length) return null;

  const safePage = Math.min(pageIndex, targets.length - 1);
  const target = targets[safePage];
  const titles = target.bookIds.map(id => target.titles?.[id] ?? id);

  return (
    <section
      className="rounded-xl border border-primary/40 bg-primary/5 p-3 shadow-sm"
      aria-label="Unsupported selected books"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-foreground">Unsupported selected books</p>
            {targets.length > 1 ? (
              <span className="text-xs tabular-nums text-muted-foreground">
                {safePage + 1} / {targets.length}
              </span>
            ) : null}
          </div>

          <div className="mt-2 rounded-md border border-primary/20 bg-background/60 p-2">
            <p className="text-xs font-medium text-foreground">{targetLabel(target)}</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{titles.join(", ")}</p>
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

          {targets.length > 1 ? (
            <nav className="mt-2 flex flex-wrap items-center justify-center gap-0.5" aria-label="Unsupported weeks">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Previous target"
                disabled={safePage === 0}
                onClick={() => setPageIndex(Math.max(0, safePage - 1))}
              >
                <ChevronLeft aria-hidden />
              </Button>
              {targets.map((item, index) => (
                <Button
                  key={targetKey(item)}
                  type="button"
                  variant={index === safePage ? "default" : "ghost"}
                  size="icon-xs"
                  aria-label={`Show ${targetLabel(item)}`}
                  aria-current={index === safePage ? "page" : undefined}
                  onClick={() => setPageIndex(index)}
                >
                  {index + 1}
                </Button>
              ))}
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="Next target"
                disabled={safePage >= targets.length - 1}
                onClick={() => setPageIndex(Math.min(targets.length - 1, safePage + 1))}
              >
                <ChevronRight aria-hidden />
              </Button>
            </nav>
          ) : null}
        </div>
      </div>
    </section>
  );
}
