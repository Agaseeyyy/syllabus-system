"use client";

import { Button } from "@/shared/components/ui/button";
import { Spinner } from "@/shared/components/ui/spinner";
import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";
import type { LoopPreviewColumn } from "@/modules/syllabus/utils/ai-suggestion-preview";
import { PendingPreview } from "./pending-preview";

export type { LoopPreviewColumn };

export type SectionAiInlineSuggestionProps = {
  sectionId: string;
  pending: string | SyllabusLoopRow[] | undefined;
  loopPreviewColumns?: LoopPreviewColumn[];
  isGenerating: boolean;
  disabled: boolean;
  disabledHint?: string;
  instruction: string;
  onInstructionChange: (value: string) => void;
  onAccept: () => void;
  onReject: () => void;
  onRegenerate: (instruction: string) => void;
};

export function SectionAiInlineSuggestion({
  sectionId,
  pending,
  loopPreviewColumns,
  isGenerating,
  disabled,
  disabledHint,
  instruction,
  onInstructionChange,
  onAccept,
  onReject,
  onRegenerate,
}: SectionAiInlineSuggestionProps) {
  const hasPending = pending !== undefined;

  return (
    <div className="flex flex-col gap-3">
      {hasPending ? (
        <div className="flex flex-col gap-2">
          <PendingPreview pending={pending} loopPreviewColumns={loopPreviewColumns} />
          <div className="flex gap-2">
            <Button type="button" size="sm" className="h-7 text-xs" onClick={onAccept}>
              Accept
            </Button>
            <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={onReject}>
              Reject
            </Button>
          </div>
        </div>
      ) : null}

      {!disabled ? (
        <div className="flex flex-col gap-1.5">
          <textarea
            id={`section-ai-instruction-${sectionId}`}
            value={instruction}
            rows={2}
            disabled={isGenerating}
            placeholder="Instructions for this section…"
            className="w-full resize-none rounded-lg border bg-transparent px-2.5 py-2 text-sm placeholder:text-muted-foreground/60 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
            onChange={(e) => onInstructionChange(e.target.value)}
          />
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              className="h-7 px-3 text-xs"
              disabled={isGenerating || (!instruction.trim() && !hasPending)}
              onClick={() => onRegenerate(instruction)}
            >
              {isGenerating ? (
                <>
                  <Spinner data-icon="inline-start" />
                  Generating…
                </>
              ) : (
                "Regenerate section"
              )}
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          {disabledHint ?? "AI generation is unavailable for this section."}
        </p>
      )}
    </div>
  );
}
