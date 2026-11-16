"use client";

import { CircleHelp, X } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import type { AiClarification } from "@/modules/syllabus/types/ai";

type ClarificationCardProps = {
  question: AiClarification;
  /** Keys of questions the instructor has already answered locally. */
  resolvedKeys?: string[];
  onAnswer: (option: "exclude" | "move_to_additional", bookIds: string[]) => void;
};

function questionKey(question: AiClarification): string {
  return [...question.bookIds].sort().join("|");
}

/**
 * Follow-up for a partially fulfilled citation request (handoff §29). The
 * proposal already contains the supported citations and excludes the named
 * book; the two buttons either acknowledge that exclusion or send a new,
 * fully re-guarded request to add the book to Suggested Additional References.
 */
export function ClarificationCard({ question, resolvedKeys = [], onAnswer }: ClarificationCardProps) {
  if (question.kind !== "unsupported_selection" || resolvedKeys.includes(questionKey(question))) return null;

  const titles = question.bookIds.map(id => question.titles?.[id] ?? id);
  const bookLabel = titles.length === 1 ? titles[0] : titles.join(", ");

  return (
    <section
      className="rounded-xl border border-primary/40 bg-primary/5 p-3 shadow-sm"
      aria-label="Partial citation question"
    >
      <div className="flex items-start gap-2">
        <CircleHelp className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-foreground">Hindi lahat ng napiling libro ay naisama</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Ang proposal ay may {question.supportedBookIds.length} na napatunayang sanggunian. Ang {" "}
            <span className="font-medium text-foreground">{bookLabel}</span> {" "}
            ay hindi nasuportahan ng ebidensya para sa hiniling na linggo, kaya hindi ito isinama.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Piliin ang gusting gawin:</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onAnswer("exclude", question.bookIds)}
            >
              <X className="size-3.5" aria-hidden />
              Huwaag isama
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => onAnswer("move_to_additional", question.bookIds)}
            >
              Ilipat sa Suggested Additional References
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Kung &quot;Huwaag isama&quot;: ang proposal ay hindi kasama na ang librong ito, i-apply lang.
          </p>
        </div>
      </div>
    </section>
  );
}
