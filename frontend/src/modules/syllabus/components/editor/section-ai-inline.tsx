"use client";

import { useState } from "react";
import { BotIcon } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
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
    <div className="mt-4">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-2 py-2 text-left text-xs text-muted-foreground hover:text-foreground transition-colors"
      >
        <BotIcon className="size-3.5 shrink-0" aria-hidden />
        <span className="font-medium">SAM</span>
        {hasPending ? (
          <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
            Suggestion ready
          </span>
        ) : null}
        {isGenerating ? (
          <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
            Generating…
          </span>
        ) : null}
        <svg
          className={cn(
            "ml-auto size-3 shrink-0 transition-transform duration-200",
            open && "rotate-180",
          )}
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
        >
          <path d="M4 6l4 4 4-4" />
        </svg>
      </button>

      {open ? (
        <SectionAiInlineSuggestion
          sectionId={sectionId}
          pending={pending}
          loopPreviewColumns={loopPreviewColumns}
          isGenerating={isGenerating}
          disabled={disabled}
          disabledHint={disabledHint}
          instruction={instruction}
          onInstructionChange={setInstruction}
          onAccept={onAccept}
          onReject={onReject}
          onRegenerate={(value) => {
            onRegenerate(value || instruction);
            setInstruction("");
          }}
        />
      ) : null}
    </div>
  );
}
