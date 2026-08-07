"use client";

import { Button } from "@/shared/components/ui/button";
import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";
import type { LoopPreviewColumn } from "@/modules/syllabus/utils/ai-suggestion-preview";
import { PendingPreview } from "./pending-preview";

export type { LoopPreviewColumn };

export type SectionAiDiffProps = {
  pending: string | SyllabusLoopRow[];
  existing?: string | SyllabusLoopRow[];
  loopPreviewColumns?: LoopPreviewColumn[];
  onAccept: () => void;
  onReject: () => void;
};

export function SectionAiDiff({
  pending,
  existing,
  loopPreviewColumns,
  onAccept,
  onReject,
}: SectionAiDiffProps) {
  const hasExisting = existing !== undefined;

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-input bg-background text-foreground">
      {hasExisting ? (
        <div className="border-b border-destructive/20 bg-destructive/5 px-3 py-2.5">
          <div className="mb-1.5 text-[10px] font-medium uppercase tracking-wide text-destructive/80">
            Current
          </div>
          <div className="text-xs leading-relaxed text-destructive/90 line-through decoration-destructive/40">
            <PendingPreview pending={existing} loopPreviewColumns={loopPreviewColumns} />
          </div>
        </div>
      ) : null}

      <div className="bg-success/5 px-3 py-2.5">
        <div className="mb-1.5 text-[10px] font-medium uppercase tracking-wide text-success/90">
          Suggested
        </div>
        <div className="min-h-10 text-xs leading-relaxed">
          <PendingPreview pending={pending} loopPreviewColumns={loopPreviewColumns} />
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-border px-3 py-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 px-3 text-xs"
          onClick={onReject}
        >
          Reject
        </Button>
        <Button
          type="button"
          size="sm"
          variant="success"
          className="h-7 px-3 text-xs"
          onClick={onAccept}
        >
          Accept
        </Button>
      </div>
    </div>
  );
}