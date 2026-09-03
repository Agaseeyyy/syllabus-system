"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { RichTextRenderer } from "@/shared/components/forms/rich-text-renderer";
import { FocusCardStepper } from "@/shared/components/workspace/focus-card-stepper";
import { isHtml } from "@/shared/utils/rich-text";
import { cn, toSafeHeaderCase } from "@/shared/utils/utils";
import { fixedLoopEntryLabel } from "@/shared/utils/section-pagination";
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
    return (
      <div className="text-xs text-foreground [&_p]:m-0 [&_p]:leading-relaxed [&_p:empty]:min-h-[1.25em] [&_p:empty]:before:content-['\00a0'] [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline">
        <RichTextRenderer value={value} />
      </div>
    );
  }
  return (
    <p className="text-xs leading-relaxed whitespace-pre-wrap">{value}</p>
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
      "border-destructive/20 bg-destructive/5 text-destructive/90 line-through decoration-destructive/40",
    suggested: "border-emerald-500/25 bg-emerald-500/5 text-foreground",
  } as const;
  const labels = { current: "Current", suggested: "Suggested" } as const;

  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-md border px-3 py-2 transition-colors",
        tones[tone]
      )}
    >
      <div className="flex items-center justify-between">
        <span
          className={cn(
            "text-[9px] font-bold uppercase tracking-wider",
            tone === "current" ? "text-destructive/80" : "text-emerald-600 dark:text-emerald-400"
          )}
        >
          {labels[tone]}
        </span>
        {code ? (
          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[9px] text-foreground">
            {code}
          </span>
        ) : null}
      </div>
      <FieldText value={text} />
    </div>
  );
}

// Neutral (never strikethrough) display of a row's locked anchor cells — the
// outcome statement the suggestion is anchored to, which the AI cannot change.
function AnchorContextBlock({ label, text }: { label: string; text: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border/70 bg-muted/30 px-3.5 py-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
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

  // 1. Generic variable richText diff: wrapped inside FieldCard by parent
  if (typeof pending === "string") {
    const hasExistingString =
      typeof existing === "string" && existing.trim().length > 0;
    return (
      <div className="flex flex-col gap-2 pt-0.5">
        {hasExistingString ? (
          <DiffRowBlock tone="current" text={existing as string} />
        ) : null}
        <DiffRowBlock tone="suggested" text={pending} />
      </div>
    );
  }

  // 2. Single-column loop rows (e.g. OBE rows, list loops)
  if (Array.isArray(pending) && !multiColumn) {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/25 px-3.5 py-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-foreground">
              {section.label}
            </span>
            <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-border/80">
              {pendingRows.length} {pendingRows.length === 1 ? "entry" : "entries"}
            </Badge>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onAccept}
              className="h-7 px-2.5 text-xs font-medium border-emerald-500/40 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 cursor-pointer gap-1"
              title="Accept suggestion"
            >
              <Check className="size-3.5" />
              <span>Accept</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onReject}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive cursor-pointer gap-1"
              title="Reject suggestion"
            >
              <X className="size-3.5" />
              <span>Reject</span>
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          {pendingRows.map((row, index) => {
            const existingText = existingRows[index]
              ? primaryLoopCellText(existingRows[index], loopPreviewColumns)
              : undefined;
            const suggestedText = primaryLoopCellText(row, loopPreviewColumns);
            const anchorText = anchorCellText(existingRows[index], anchorColumns);
            return (
              <div
                key={index}
                className="flex flex-col gap-2 rounded-lg border border-border/70 p-3.5 bg-card/60 shadow-2xs"
              >
                <div className="flex items-center justify-between border-b border-border/40 pb-2">
                  <span className="text-xs font-semibold text-foreground">
                    Entry {index + 1}
                  </span>
                  {anchorText ? (
                    <span className="text-[11px] text-muted-foreground truncate max-w-xs">
                      {anchorText}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-col gap-2 pt-0.5">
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
        </div>
      </div>
    );
  }

  // 3. Multi-column loop rows (e.g. Course Requirements, Course Outline, Learning Plan)
  const suggestedRow = pendingRows[safeIndex];
  const existingRow = existingRows[safeIndex];
  const rowAnchorText = anchorCellText(existingRow, anchorColumns);

  return (
    <div className="flex flex-col gap-3">
      <FocusCardStepper
        viewMode="stepper"
        activeIndex={safeIndex}
        totalCount={pendingRows.length}
        onNavigate={(idx) => setRowIndex(idx)}
        canAddRow={false}
        canRemoveRow={false}
        entryLabel={fixedLoopEntryLabel(section.id, safeIndex)}
        statsBadge={
          section.kind === "loop" ? (
            <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-border/80">
              {getRowCompletedCount(section, suggestedRow, undefined)}/
              {Object.keys(suggestedRow ?? {}).length} fields
            </Badge>
          ) : null
        }
        extraControls={
          <div className="flex items-center gap-1.5 ml-auto sm:ml-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onAccept}
              className="h-7 px-2.5 text-xs font-medium border-emerald-500/40 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 cursor-pointer gap-1"
              title="Accept suggestions for this section"
            >
              <Check className="size-3.5" />
              <span>Accept</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onReject}
              className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive cursor-pointer gap-1"
              title="Reject suggestions for this section"
            >
              <X className="size-3.5" />
              <span>Reject</span>
            </Button>
          </div>
        }
      />

      {rowAnchorText ? (
        <AnchorContextBlock label="Outcome" text={rowAnchorText} />
      ) : null}

      <div className="grid w-full grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {(loopPreviewColumns ?? []).map((column) => {
          const suggestedValue = String(suggestedRow?.[column.name] ?? "").trim();
          const existingValue = String(existingRow?.[column.name] ?? "").trim();
          if (!suggestedValue && !existingValue) return null;
          const hasTable = suggestedValue.includes("<table") || existingValue.includes("<table");

          return (
            <div
              key={column.name}
              className={cn(
                "flex flex-col gap-2 rounded-lg border border-border/70 p-3.5 bg-card/60 transition-colors shadow-2xs col-span-1 min-w-0 max-w-full overflow-hidden",
                hasTable && "col-span-full md:col-span-2 lg:col-span-3"
              )}
            >
              {/* Field Header matching normal card */}
              <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-2">
                <label className="text-xs font-semibold text-foreground truncate min-w-0 flex-1">
                  {toSafeHeaderCase(column.label || column.name)}
                </label>
              </div>

              {/* Diff Content */}
              <div className="flex flex-col gap-2 pt-0.5">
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
            </div>
          );
        })}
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