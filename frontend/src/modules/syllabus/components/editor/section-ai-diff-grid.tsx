"use client";

import { Lock } from "lucide-react";
import type { ReactNode, CSSProperties, Ref } from "react";
import { Badge } from "@/shared/components/ui/badge";
import { cn, toSafeHeaderCase } from "@/shared/utils/utils";
import {
  anchorCellText,
  deriveIndicatorCode,
  AiFieldDiff,
  FieldText,
  isRemovedRow,
} from "@/modules/syllabus/components/editor/section-ai-diff-parts";
import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";
import type { LoopPreviewColumn } from "@/modules/syllabus/utils/ai-suggestion-preview";

type SectionAiDiffGridProps = {
  reviewFormatting?: boolean;
  renderOperationReview?: (index: number, field: string, includeRow?: boolean) => ReactNode;
  pendingRows: SyllabusLoopRow[];
  existingRows: SyllabusLoopRow[];
  loopPreviewColumns?: LoopPreviewColumn[];
  anchorColumns?: LoopPreviewColumn[];
  rowCount: number;
  safeIndex: number;
  onRowSelect: (index: number) => void;
  onReviewField?: (rowIndex: number, field: string, decision: "accept" | "reject") => void;
  disabled?: boolean;
  fieldReviewDisabledHint?: string;
  reviewedFields?: Record<string, "accept" | "reject">;
  highlightRowIndex?: number | null;
  focusRowRef?: Ref<HTMLTableRowElement>;
};

export function SectionAiDiffGrid({
  reviewFormatting,
  renderOperationReview,
  pendingRows,
  existingRows,
  loopPreviewColumns,
  anchorColumns,
  rowCount,
  safeIndex,
  onRowSelect,
  onReviewField,
  disabled,
  fieldReviewDisabledHint,
  reviewedFields,
  highlightRowIndex,
  focusRowRef,
}: SectionAiDiffGridProps) {
  return (
    <div className="flex flex-col gap-2.5 pt-1">
      <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-2xs">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b bg-muted/40 text-muted-foreground font-semibold">
              <th className="w-10 px-2.5 py-2.5 text-center">#</th>
              {anchorColumns && anchorColumns.length > 0 && (
                <th className="px-3 py-2.5 min-w-45">
                  <div className="flex items-center gap-1.5 text-foreground font-semibold">
                    <span>Outcome</span>
                    <Badge variant="muted" size="xs" normal>
                      <Lock className="size-2" />
                      <span>Fixed</span>
                    </Badge>
                  </div>
                </th>
              )}
              {(loopPreviewColumns ?? []).map((col) => (
                <th key={col.name} className="px-3 py-2.5 min-w-55">
                  <span className="text-foreground font-semibold">
                    {toSafeHeaderCase(col.label || col.name)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {Array.from({ length: rowCount }).map((_, idx) => {
              const sRow = pendingRows[idx];
              const eRow = existingRows[idx];
              const anchor = anchorCellText(eRow, anchorColumns);
              const isCurrentRow = idx === safeIndex;
              const isHighlighted = highlightRowIndex === idx;
              const isRemoved = isRemovedRow(sRow);

              return (
                <tr
                  key={`diff-row-${idx}`}
                  ref={isCurrentRow ? focusRowRef : undefined}
                  data-loop-focus-highlight={isHighlighted ? "true" : undefined}
                  onClick={() => onRowSelect(idx)}
                  title={isRemoved ? "This row is removed when you accept." : undefined}
                  className={cn(
                    "group/row hover:bg-muted/25 transition-colors cursor-pointer",
                    isCurrentRow && "bg-primary/5 font-medium",
                    isHighlighted && "ring-2 ring-inset ring-primary/70",
                    isRemoved && "bg-destructive/5"
                  )}
                >
                  <td className="w-10 px-2.5 py-2 text-center font-mono text-xs text-muted-foreground/60 align-top pt-3">
                    {idx + 1}
                  </td>
                  {anchorColumns && anchorColumns.length > 0 && (
                    <td className="px-3 py-2 align-top text-xs text-muted-foreground min-w-45">
                      {anchor ? <FieldText value={anchor} /> : "—"}
                    </td>
                  )}
                  {(loopPreviewColumns ?? []).map((col) => {
                    const eVal = String(eRow?.[col.name] ?? "").trim();
                    const sVal = isRemoved ? "" : sRow && !Object.hasOwn(sRow, col.name) ? eVal : String(sRow?.[col.name] ?? "").trim();
                    if (!sVal && !eVal) {
                      return (
                        <td key={col.name} className="px-3 py-2 align-top text-muted-foreground/40 italic text-xs">
                          —
                        </td>
                      );
                    }

                    return (
                      <td key={col.name} className="px-3 py-2 align-top min-w-55"
                        style={{ "--field-text-align": col.defaultAlignment } as CSSProperties}>
                        <div className="flex flex-col gap-1.5">
                            <AiFieldDiff
                              reviewFormatting={reviewFormatting}
                              current={eVal}
                              suggested={sVal}
                              disabled={disabled}
                              disabledHint={fieldReviewDisabledHint}
                              reviewed={reviewedFields?.[JSON.stringify([idx, col.name])]}
                              onAccept={onReviewField ? () => onReviewField(idx, col.name, "accept") : undefined}
                              onReject={onReviewField ? () => onReviewField(idx, col.name, "reject") : undefined}
                              code={
                                /indicator|evidence/i.test(col.name)
                                  ? deriveIndicatorCode(anchor)
                                  : undefined
                              }
                            />
                            {renderOperationReview?.(idx, col.name, col === loopPreviewColumns?.[0])}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
