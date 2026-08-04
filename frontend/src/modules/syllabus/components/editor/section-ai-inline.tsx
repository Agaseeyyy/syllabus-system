"use client";

import { useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/components/ui/collapsible";
import { cn } from "@/shared/utils/utils";
import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";

import { SectionAiInlineSuggestion, type LoopPreviewColumn } from "./section-ai-inline-suggestion";

export type { LoopPreviewColumn };

export type SectionAiInlineProps = {
  sectionId: string;
  pending: string | SyllabusLoopRow[] | undefined;
  loopPreviewColumns?: LoopPreviewColumn[];
  isGenerating: boolean;
  disabled: boolean;
  disabledHint?: string;
  onAccept: () => void;
  onReject: () => void;
  onRegenerate: (instruction: string) => void;
};

export function SectionAiInline({
  sectionId,
  pending,
  loopPreviewColumns,
  isGenerating,
  disabled,
  disabledHint,
  onAccept,
  onReject,
  onRegenerate,
}: SectionAiInlineProps) {
  const [instruction, setInstruction] = useState("");
  const [open, setOpen] = useState(true);

  const hasPending = pending !== undefined;

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="mt-4 overflow-hidden rounded-lg border border-primary/25 bg-primary/5"
    >
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className="flex h-auto min-h-11 w-full items-center gap-2 rounded-none px-3 py-2.5 text-left hover:bg-primary/10"
        >
          <Sparkles className="size-3.5 shrink-0 text-primary" aria-hidden />
          <span className="flex flex-1 flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              AI assistant
            </span>
            {hasPending ? (
              <Badge variant="secondary" className="font-normal">
                Review suggestion
              </Badge>
            ) : null}
            {isGenerating ? (
              <Badge variant="outline" className="font-normal">
                Generating…
              </Badge>
            ) : null}
          </span>
          <ChevronDown
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform duration-200",
              open && "rotate-180",
            )}
            aria-hidden
          />
        </Button>
      </CollapsibleTrigger>

      <CollapsibleContent className="border-t border-primary/15 px-3 pb-3 pt-2">
        <SectionAiInlineSuggestion
          sectionId={sectionId}
          pending={pending}
          loopPreviewColumns={loopPreviewColumns}
          isGenerating={isGenerating}
          disabled={disabled}
          disabledHint={disabledHint}
          onAccept={onAccept}
          onReject={onReject}
          onRegenerate={(value) => {
            onRegenerate(value || instruction);
            setInstruction("");
          }}
        />
      </CollapsibleContent>
    </Collapsible>
  );
}
