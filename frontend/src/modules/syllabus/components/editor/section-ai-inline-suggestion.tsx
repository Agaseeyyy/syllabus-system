"use client";

import { Button } from "@/shared/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/shared/components/ui/field";
import { Textarea } from "@/shared/components/ui/textarea";
import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";
import type { LoopPreviewColumn } from "@/modules/syllabus/lib/helpers/ai-suggestion-preview";
import { PendingPreview } from "./pending-preview";

export type { LoopPreviewColumn };

export type SectionAiInlineSuggestionProps = {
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

export function SectionAiInlineSuggestion({
  sectionId,
  pending,
  loopPreviewColumns,
  isGenerating,
  disabled,
  disabledHint,
  onAccept,
  onReject,
  onRegenerate,
}: SectionAiInlineSuggestionProps) {
  const hasPending = pending !== undefined;

  return (
    <div className="space-y-3">
      {!disabled ? (
        <Field>
          <FieldLabel htmlFor={`section-ai-instruction-${sectionId}`}>
            Instructions for this section (optional)
          </FieldLabel>
          <Textarea
            id={`section-ai-instruction-${sectionId}`}
            rows={2}
            placeholder="e.g. emphasize outcomes aligned to PO3…"
            disabled={isGenerating}
            className="resize-none text-sm"
            onChange={() => {
              /* controlled by parent via instruction prop pattern if needed */
            }}
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="w-fit"
            disabled={isGenerating}
            onClick={() => onRegenerate("")}
          >
            {isGenerating ? "Generating…" : "Regenerate section"}
          </Button>
        </Field>
      ) : (
        <FieldDescription className="text-xs">
          {disabledHint ??
            "AI generation is unavailable for this section right now."}
        </FieldDescription>
      )}

      {hasPending ? (
        <div className="space-y-2 border-t border-primary/15 pt-3">
          <p className="text-xs font-medium text-foreground">
            Suggested update — review before accepting
          </p>
          <PendingPreview pending={pending} loopPreviewColumns={loopPreviewColumns} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={onAccept}>
              Accept
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={onReject}>
              Reject
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
