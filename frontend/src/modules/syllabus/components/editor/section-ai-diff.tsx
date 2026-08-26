"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { RichTextRenderer } from "@/shared/components/forms/rich-text-renderer";
import { LoopPagination } from "@/shared/components/pagination/loop-pagination";
import { isHtml } from "@/shared/utils/rich-text";
import { toSafeHeaderCase } from "@/shared/utils/utils";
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
  /** Editable (unlocked) columns — the only cells AI suggestions may change. */
  loopPreviewColumns?: LoopPreviewColumn[];
  /** Locked anchor columns (e.g. outcome texts) shown as neutral row context, never diffed. */
  anchorColumns?: LoopPreviewColumn[];
  onAccept: () => void;
  onReject: () => void;
};

// Derive an indicator code label from a row's outcome anchor text
// ("PO1: Understand…" -> "PI 1:", "CO2: Analyze…" -> "CI 2:") using the same
// trailing-O -> I convention as the backend prompt rule.
function deriveIndicatorCode(
  anchorText: string | undefined,
): string | undefined {
  const match = (anchorText ?? "").trim().match(/^([A-Za-z]{1,6})\s*[-_.]?(\d+)/);
  if (!match) return undefined;
  const letters = match[1].toUpperCase();
  const indicatorLetters = letters.endsWith("O")
    ? `${letters.slice(0, -1)}I`
    : letters;
  return `${indicatorLetters} ${match[2]}:`;
}

function anchorCellText(
  row: SyllabusLoopRow | undefined,
  anchorColumns?: LoopPreviewColumn[],
) {
  if (!row || !anchorColumns?.length) return undefined;
  const parts = anchorColumns
    .map((column) => String(row[column.name] ?? "").trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

function FieldText({ value }: { value: string }) {
  if (isHtml(value)) {
    return <RichTextRenderer value={value} />;
  }
  return (
    <p className="text-sm leading-relaxed whitespace-pre-wrap">{value}</p>
  );
}

function DiffRowBlock({
  tone,
  text,
  code,
}: {
  tone: "current" | "suggested";
  text: string;
  code?: string;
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
        {code ? (
          <span className="ml-2 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] normal-case text-foreground">
            {code}
          </span>
        ) : null}
      </p>
      <FieldText value={text} />
    </div>
  );
}

// Neutral (never strikethrough) display of a row's locked anchor cells — the
// outcome statement the suggestion is anchored to, which the AI cannot change.
function AnchorContextBlock({ label, text }: { label: string; text: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-input bg-muted/40 px-3 py-2">
      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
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
  anchorColumns,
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

  // Every entry listed like the live single-column field (e.g. OBE rows).
  if (Array.isArray(pending) && !multiColumn) {
    return (
      <div className="flex flex-col gap-2">
        {pendingRows.map((row, index) => {
          const existingText = existingRows[index]
            ? primaryLoopCellText(existingRows[index], loopPreviewColumns)
            : undefined;
          const suggestedText = primaryLoopCellText(row, loopPreviewColumns);
          const anchorText = anchorCellText(existingRows[index], anchorColumns);
          return (
            <div key={index} className="flex items-start gap-3">
              <span className="mt-2 w-8 shrink-0 text-end text-xs text-muted-foreground">
                {index + 1}.
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                {anchorText ? (
                  <AnchorContextBlock label="Outcome" text={anchorText} />
                ) : null}
                {existingText ? (
                  <DiffRowBlock tone="current" text={existingText} />
                ) : null}
                <DiffRowBlock
                  tone="suggested"
                  text={suggestedText}
                  code={deriveIndicatorCode(anchorText)}
                />
              </div>
            </div>
          );
        })}
        <Actions onReject={onReject} onAccept={onAccept} />
      </div>
    );
  }

  const pageItems =
    multiColumn && pendingRows.length > 1
      ? buildPageIndices(safeIndex, pendingRows.length)
      : [0];
  const suggestedRow = pendingRows[safeIndex];
  const existingRow = existingRows[safeIndex];
  const rowAnchorText = anchorCellText(existingRow, anchorColumns);

  // Generic variable richText diff: handle string pending/existing via type check (no section-name hardcoding)
  if (typeof pending === "string") {
    const hasExistingString =
      typeof existing === "string" && existing.trim().length > 0;
    return (
      <div className="flex flex-col gap-3">
        <p className="truncate text-sm font-medium">{section.label}</p>
        {hasExistingString ? (
          <DiffRowBlock tone="current" text={existing as string} />
        ) : null}
        <DiffRowBlock tone="suggested" text={pending} />
        <div className="flex justify-end">
          <Actions onReject={onReject} onAccept={onAccept} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="truncate text-sm font-medium">
          {typeof pending === "string"
            ? section.label
            : fixedLoopEntryLabel(section.id, safeIndex)}
        </p>
        {multiColumn && section.kind === "loop" ? (
          <Badge variant="secondary" className="w-fit shrink-0">
            {getRowCompletedCount(section, suggestedRow, undefined)}/
            {Object.keys(suggestedRow ?? {}).length} fields
          </Badge>
        ) : null}
      </div>

      {rowAnchorText ? (
        <AnchorContextBlock label="Outcome" text={rowAnchorText} />
      ) : null}

      {multiColumn ? (
        <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
          {(loopPreviewColumns ?? []).map((column) => {
            const suggestedValue = String(
              suggestedRow?.[column.name] ?? "",
            ).trim();
            const existingValue = String(
              existingRow?.[column.name] ?? "",
            ).trim();
            if (!suggestedValue && !existingValue) return null;
            return (
              <div key={column.name} className="flex min-w-0 flex-col gap-1.5">
                <p className="truncate text-xs font-medium text-muted-foreground">
                  {toSafeHeaderCase(column.label)}
                </p>
                {existingValue ? (
                  <DiffRowBlock tone="current" text={existingValue} />
                ) : null}
                <DiffRowBlock
                  tone="suggested"
                  text={suggestedValue}
                  code={
                    /indicator|evidence/i.test(column.name)
                      ? deriveIndicatorCode(rowAnchorText)
                      : undefined
                  }
                />
              </div>
            );
          })}
        </div>
      ) : (
        <>
          {hasRow(existingRow, loopPreviewColumns) ? (
            <DiffRowBlock
              tone="current"
              text={primaryLoopCellText(existingRow ?? [], loopPreviewColumns)}
            />
          ) : null}
          <DiffRowBlock
            tone="suggested"
            text={
              typeof pending === "string"
                ? pending
                : primaryLoopCellText(suggestedRow ?? [], loopPreviewColumns)
            }
            code={deriveIndicatorCode(rowAnchorText)}
          />
        </>
      )}

      <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
        <LoopPagination
          sectionId={section.id}
          safeIndex={safeIndex}
          rowCount={pendingRows.length}
          pageItems={pageItems}
          onPageChange={setRowIndex}
        />
        <Actions onReject={onReject} onAccept={onAccept} />
      </div>
    </div>
  );
}

function hasRow(
  row: SyllabusLoopRow | undefined,
  loopPreviewColumns?: LoopPreviewColumn[],
) {
  if (!row) return false;
  if (loopPreviewColumns?.length) {
    return loopPreviewColumns.some(
      (column) => String(row[column.name] ?? "").trim().length > 0,
    );
  }
  return nonEmptyValues(row).length > 0;
}

function Actions({
  onReject,
  onAccept,
}: {
  onReject: () => void;
  onAccept: () => void;
}) {
  return (
    <div className="flex items-center justify-end gap-1.5">
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="size-7 text-muted-foreground hover:text-foreground"
        onClick={onReject}
        aria-label="Reject suggestion"
      >
        <X className="size-4" aria-hidden />
      </Button>
      <Button
        type="button"
        size="icon"
        variant="success"
        className="size-7 rounded-full"
        onClick={onAccept}
        aria-label="Accept suggestion"
      >
        <Check className="size-4" aria-hidden />
      </Button>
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