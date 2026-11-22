"use client";

import { AlertTriangle, CircleHelp, X } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import type { AiClarification } from "@/modules/syllabus/types/ai";
import type { ClarificationOption } from "@syllabus-system/shared";

type ClarificationCardProps = {
  question: AiClarification;
  /** Keys of questions the instructor has already answered locally. */
  resolvedKeys?: string[];
  onAnswer: (option: ClarificationOption, bookIds: string[]) => void;
};

function questionKey(question: AiClarification): string {
  return [...question.bookIds].sort().join("|");
}

/**
 * Follow-up for a partially fulfilled citation request (handoff §29, §49). The
 * proposal already contains the supported citations and excludes the named
 * book; the buttons either acknowledge that exclusion, send a new fully
 * re-guarded request to add the book to Suggested Additional References, or
 * (when the question offers it) explicitly override the evidence refusal and
 * include the book anyway. The third button is rendered only when present in
 * the question's fixed option set, so it never becomes a general bypass.
 */
export function ClarificationCard({ question, resolvedKeys = [], onAnswer }: ClarificationCardProps) {
  if (question.kind !== "unsupported_selection" || resolvedKeys.includes(questionKey(question))) return null;

  const titles = question.bookIds.map(id => question.titles?.[id] ?? id);
  const bookLabel = titles.length === 1 ? titles[0] : titles.join(", ");
  // §79 — with no instructor selection the named books are the model's own
  // candidates. Calling them "selected books" is false (live C1 replay).
  const candidateSource = question.selectionSource === "candidate" || question.noInstructorSelection === true;

  return (
    <section
      className="rounded-xl border border-primary/40 bg-primary/5 p-3 shadow-sm"
      aria-label="Partial citation question"
    >
      <div className="flex items-start gap-2">
        <CircleHelp className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground">
            {candidateSource ? "Not all candidate books could be included" : "Not all selected books could be included"}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {question.supportedBookIds.length === 0
              ? "No verified citation could be proposed. "
              : `The proposal contains ${question.supportedBookIds.length} verified citation${question.supportedBookIds.length === 1 ? "" : "s"}. `}
            <span className="font-medium text-foreground">{bookLabel}</span> {" "}
            was not supported by evidence for the requested week, so it was left out.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Choose what to do:</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onAnswer("exclude", question.bookIds)}
            >
              <X className="size-3.5" aria-hidden />
              Don&apos;t include
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => onAnswer("move_to_additional", question.bookIds)}
            >
              Move to Suggested Additional References
            </Button>
            {question.options.includes("include_anyway") ? (
              <Button
                type="button"
                size="sm"
                variant="soft-destructive"
                onClick={() => onAnswer("include_anyway", question.bookIds)}
              >
                <AlertTriangle className="size-3.5" aria-hidden />
                Include anyway (no evidence)
              </Button>
            ) : null}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            With &quot;Don&apos;t include&quot;, the proposal already excludes this book, so you can apply it directly.
          </p>
          {question.options.includes("include_anyway") ? (
            <p className="mt-1 text-xs text-destructive">
              Include anyway is an explicit instructor override. The evidence review found no topic support for {bookLabel}; the citation will be marked as an override in the proposal and events. Nothing is applied automatically.
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
