"use client";

import { useState } from "react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { RichTextRenderer } from "@/shared/components/forms/rich-text-renderer";
import { LoopPagination } from "@/shared/components/pagination/loop-pagination";
import { isHtml } from "@/shared/utils/rich-text";
import {
  buildPageIndices,
  fixedLoopEntryLabel,
} from "@/shared/utils/section-pagination";
import { getRowCompletedCount } from "@/modules/syllabus/utils/syllabus-section";
import {
  nonEmptyValues,
  primaryLoopCellText,
  type LoopPreviewColumn,
} from "@/modules/syllabus/utils/ai-suggestion-preview";
import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";

export type { LoopPreviewColumn };

export type SectionAiDiffProps = {
  section: EditableSyllabusSection;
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

function DiffRowBlock({
  label,
  tone,
  text,
}: {
  label: string;
  tone: "current" | "suggested";
  text: string;
}) {
  const tones = {
    current:
      "border-destructive/25 bg-destructive/5 text-destructive/90 line-through decoration-destructive/40",
    suggested: "border-success/25 bg-success/5",
  } as const;
  const labels = { current: "Current", suggested: "Suggested" } as const;

  return (
    <div
      className={`flex flex-col gap-1 rounded-lg border border-input bg-background px-3 py-2.5 ${tones[tone]}`}
    >
      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        {labels[tone]}
      </p>
      <FieldText value={text} />
    </div>
  );
}

export function SectionAiDiff({
  section,
  pending,
  existing,
  loopPreviewColumns,
  onAccept,
  onReject,
}: SectionAiDiffProps) {
  const pendingRows = Array.isArray(pending) ? pending : [];
  const existingRows = Array.isArray(existing) ? existing : [];
  const multiColumn =
    pendingRows.length > 0 &&
    !isSingleColumn(pendingRows, loopPreviewColumns);
  const [rowIndex, setRowIndex] = useState(0);

  const safeIndex =
    pendingRows.length > 0 ? Math.min(rowIndex, pendingRows.length - 1) : 0;
  const hasExisting = existing !== undefined;

  function rowText(
    rows: SyllabusLoopRow[],
    index: number,
    fallback: string,
  ) {
    return rows[index] ? primaryLoopCellText(rows[index], loopPreviewColumns) : fallback;
  }

  // Every entry listed like the live single-column field (e.g. OBE rows).
  if (Array.isArray(pending) && !multiColumn) {
    return (
      <div className="flex flex-col gap-2">
        {pendingRows.map((row, index) => {
          const existingText = existingRows[index]
            ? primaryLoopCellText(existingRows[index], loopPreviewColumns)
            : undefined;
          const suggestedText = primaryLoopCellText(row, loopPreviewColumns);
          return (
            <div key={index} className="flex items-start gap-3">
              <span className="mt-2 w-8 shrink-0 text-end text-xs text-muted-foreground">
                {index + 1}.
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                {existingText ? (
                  <DiffRowBlock label={section.label} tone="current" text={existingText} />
                ) : null}
                <DiffRowBlock label={section.label} tone="suggested" text={suggestedText} />
              </div>
            </div>
          );
        })}
        <div className="flex justify-end gap-2">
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

  const suggestedText =
    typeof pending === "string"
      ? pending
      : rowText(pendingRows, safeIndex, "");
  const existingText = existingRows[safeIndex]
    ? primaryLoopCellText(existingRows[safeIndex], loopPreviewColumns)
    : undefined;
  const pageItems =
    multiColumn && pendingRows.length > 1
      ? buildPageIndices(safeIndex, pendingRows.length)
      : [0];

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-sm font-medium">
          {typeof pending === "string"
            ? section.label
            : fixedLoopEntryLabel(section.id, safeIndex)}
        </p>
        {multiColumn && section.kind === "loop" ? (
          <Badge variant="secondary" className="w-fit shrink-0">
            {getRowCompletedCount(section, pendingRows[safeIndex], undefined)}/
            {Object.keys(pendingRows[safeIndex] ?? {}).length} fields
          </Badge>
        ) : null}
      </div>

      {hasExisting && existingText ? (
        <DiffRowBlock label={section.label} tone="current" text={existingText} />
      ) : null}
      <DiffRowBlock label={section.label} tone="suggested" text={suggestedText} />

      <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
        <LoopPagination
          sectionId={section.id}
          safeIndex={safeIndex}
          rowCount={pendingRows.length}
          pageItems={pageItems}
          onPageChange={setRowIndex}
        />
        <div className="flex justify-end gap-2">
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