"use client";

import { useState } from "react";
import { AlertTriangle, ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { buildPageIndices } from "@/shared/utils/section-pagination";
import type { AiClarification, SelectedBookOverrideTarget } from "@/modules/syllabus/types/ai";

type SelectedBookOverrideCardProps = {
  question: AiClarification;
  resolvedKeys?: string[];
  onAnswer: (option: "exclude" | "move_to_additional" | "include_anyway", target: SelectedBookOverrideTarget) => void;
  /** Navigation only: focus the target row in the draft; never resolves the question. */
  onViewTarget?: (target: SelectedBookOverrideTarget) => void;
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
 * One target is shown at a time. The pager is windowed (first/last plus the
 * current neighbourhood) so even a 12-target run keeps the card on one row.
 */
export function SelectedBookOverrideCard({
  question,
  resolvedKeys = [],
  onAnswer,
  onViewTarget,
}: SelectedBookOverrideCardProps) {
  const [pageIndex, setPageIndex] = useState(0);
  if (question.kind !== "unsupported_selection" || !Array.isArray(question.targets)) return null;
  const answered = new Set((question.answers ?? []).map(answer => targetKey({ ...answer, week: "", titles: {} })));
  const targets = question.targets.filter(target =>
    !resolvedKeys.includes(targetKey(target)) && !answered.has(targetKey(target)));
  if (!targets.length) return null;

  const safePage = Math.min(pageIndex, targets.length - 1);
  const target = targets[safePage];
  const titles = target.bookIds.map(id => target.titles?.[id] ?? id);
  const pageItems = buildPageIndices(safePage, targets.length);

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
            <div className="flex items-center justify-between gap-2">
              <p className="min-w-0 truncate text-xs font-medium text-foreground">{targetLabel(target)}</p>
              {onViewTarget ? (
                <Button
                  type="button"
                  variant="quiet"
                  size="xs"
                  className="-mr-1.5 shrink-0"
                  aria-label={`View ${targetLabel(target)} in the draft`}
                  onClick={() => onViewTarget(target)}
                >
                  View week
                  <ArrowUpRight data-icon="inline-end" aria-hidden />
                </Button>
              ) : null}
            </div>
            <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground" title={titles.join(", ")}>
              {titles.join(", ")}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="soft-destructive"
                className="col-span-2"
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
                variant="outline"
                onClick={() => onAnswer("exclude", target)}
              >
                Don&apos;t include
              </Button>
            </div>
          </div>

          {targets.length > 1 ? (
            <nav className="mt-2 flex flex-nowrap items-center justify-center gap-0.5" aria-label="Unsupported weeks">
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
              {pageItems.map((item, index) =>
                item === "ellipsis" ? (
                  <span
                    key={`ellipsis-${index}`}
                    className="flex size-6 items-center justify-center text-xs text-muted-foreground"
                    aria-hidden
                  >
                    …
                  </span>
                ) : (
                  <Button
                    key={item}
                    type="button"
                    variant={item === safePage ? "default" : "ghost"}
                    size="icon-xs"
                    aria-label={`Show ${targetLabel(targets[item])}`}
                    aria-current={item === safePage ? "page" : undefined}
                    onClick={() => setPageIndex(item)}
                  >
                    {item + 1}
                  </Button>
                ),
              )}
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
