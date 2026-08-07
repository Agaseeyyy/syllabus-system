"use client";

import { Button } from "@/shared/components/ui/button";
import { RichTextRenderer } from "@/shared/components/forms/rich-text-renderer";
import { isHtml } from "@/shared/utils/rich-text";
import {
  nonEmptyValues,
  primaryLoopCellText,
  type LoopPreviewColumn,
} from "@/modules/syllabus/utils/ai-suggestion-preview";
import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";

export type { LoopPreviewColumn };

export type SectionAiDiffProps = {
  pending: string | SyllabusLoopRow[];
  existing?: string | SyllabusLoopRow[];
  loopPreviewColumns?: LoopPreviewColumn[];
  onAccept: () => void;
  onReject: () => void;
};

function FieldText({ value }: { value: string }) {
  if (isHtml(value)) {
    return <RichTextRenderer value={value} />;
  }
  return (
    <p className="text-sm leading-relaxed whitespace-pre-wrap">{value}</p>
  );
}

export function SectionAiDiff({
  pending,
  existing,
  loopPreviewColumns,
  onAccept,
  onReject,
}: SectionAiDiffProps) {
  const hasExisting = existing !== undefined;
  const pendingText =
    typeof pending === "string"
      ? pending
      : Array.isArray(pending) && pending.length > 0
        ? primaryLoopCellText(pending[0], loopPreviewColumns)
        : "";
  const existingText =
    typeof existing === "string"
      ? existing
      : Array.isArray(existing) && existing.length > 0
        ? primaryLoopCellText(existing[0], loopPreviewColumns)
        : undefined;
  const showPendingList =
    Array.isArray(pending) && !isSingleColumn(pending, loopPreviewColumns);

  return (
    <div className="overflow-hidden rounded-lg border border-input bg-background">
      {hasExisting && existingText ? (
        <div className="border-b border-destructive/20 bg-destructive/5 px-3 py-2">
          <div className="text-xs text-destructive line-through decoration-destructive/50">
            <FieldText value={existingText} />
          </div>
        </div>
      ) : null}

      <div className="bg-success/5 px-3 py-2">
        {showPendingList ? (
          <PendingLoopRows
            rows={pending as SyllabusLoopRow[]}
            loopPreviewColumns={loopPreviewColumns}
          />
        ) : (
          <FieldText value={pendingText} />
        )}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/30 px-3 py-2">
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

function isSingleColumn(
  rows: SyllabusLoopRow[],
  loopPreviewColumns?: LoopPreviewColumn[],
) {
  return (
    loopPreviewColumns?.length === 1 &&
    rows.every((row) => nonEmptyValues(row).length <= 1)
  );
}

function PendingLoopRows({
  rows,
  loopPreviewColumns,
}: {
  rows: SyllabusLoopRow[];
  loopPreviewColumns?: LoopPreviewColumn[];
}) {
  return (
    <div className="flex flex-col gap-3">
      {rows.map((row, index) => (
        <div key={index} className="flex flex-col gap-1">
          <p className="text-xs font-medium text-muted-foreground">
            Entry {index + 1}
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {Object.entries(row).map(([key, value]) => {
              const label =
                loopPreviewColumns?.find((c) => c.name === key)?.label ??
                key;
              const text = String(value ?? "");
              if (!text.trim()) return null;
              return (
                <div key={key} className="rounded-md bg-muted/40 px-2 py-1.5">
                  <p className="mb-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                    {label}
                  </p>
                  <FieldText value={text} />
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}