"use client";

import { Lock } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { cn, toSafeHeaderCase } from "@/shared/utils/utils";
import {
  anchorCellText,
  deriveIndicatorCode,
  DiffRowBlock,
} from "@/modules/syllabus/components/editor/section-ai-diff-parts";
import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";
import type { LoopPreviewColumn } from "@/modules/syllabus/utils/ai-suggestion-preview";

type SectionAiDiffGridProps = {
  pendingRows: SyllabusLoopRow[];
  existingRows: SyllabusLoopRow[];
  loopPreviewColumns?: LoopPreviewColumn[];
  anchorColumns?: LoopPreviewColumn[];
  rowCount: number;
  safeIndex: number;
  onRowSelect: (index: number) => void;
};

export function SectionAiDiffGrid({
  pendingRows,
  existingRows,
  loopPreviewColumns,
  anchorColumns,
  rowCount,
  safeIndex,
  onRowSelect,
}: SectionAiDiffGridProps) {
  return (
    <div className="flex flex-col gap-2.5 pt-1">
      <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-2xs">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b bg-muted/40 text-muted-foreground font-semibold">
              <th className="w-10 px-2.5 py-2.5 text-center">#</th>
              {anchorColumns && anchorColumns.length > 0 && (
                <th className="px-3 py-2.5 min-w-[180px]">
                  <div className="flex items-center gap-1.5 text-foreground font-semibold">
                    <span>Outcome</span>
                    <Badge
                      variant="outline"
                      className="h-4 px-1 text-xs font-normal border-muted-foreground/30 text-muted-foreground gap-0.5"
                    >
                      <Lock className="size-2" />
                      <span>Fixed</span>
                    </Badge>
                  </div>
                </th>
              )}
              {(loopPreviewColumns ?? []).map((col) => (
                <th key={col.name} className="px-3 py-2.5 min-w-[220px]">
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

              return (
                <tr
                  key={`diff-row-${idx}`}
                  onClick={() => onRowSelect(idx)}
                  className={cn(
                    "group/row hover:bg-muted/25 transition-colors cursor-pointer",
                    isCurrentRow && "bg-primary/5 font-medium"
                  )}
                >
                  <td className="w-10 px-2.5 py-2 text-center font-mono text-xs text-muted-foreground/60 align-top pt-3">
                    {idx + 1}
                  </td>
                  {anchorColumns && anchorColumns.length > 0 && (
                    <td className="px-3 py-2 align-top text-xs text-muted-foreground min-w-[180px]">
                      {anchor || "—"}
                    </td>
                  )}
                  {(loopPreviewColumns ?? []).map((col) => {
                    const sVal = String(sRow?.[col.name] ?? "").trim();
                    const eVal = String(eRow?.[col.name] ?? "").trim();
                    if (!sVal && !eVal) {
                      return (
                        <td key={col.name} className="px-3 py-2 align-top text-muted-foreground/40 italic text-xs">
                          —
                        </td>
                      );
                    }

                    const hasChanges = sVal !== eVal;

                    return (
                      <td key={col.name} className="px-3 py-2 align-top min-w-[220px]">
                        <div className="flex flex-col gap-1.5">
                          {eVal && hasChanges ? (
                            <DiffRowBlock tone="current" text={eVal} />
                          ) : null}
                          {sVal ? (
                            <DiffRowBlock
                              tone="suggested"
                              text={sVal}
                              code={
                                /indicator|evidence/i.test(col.name)
                                  ? deriveIndicatorCode(anchor)
                                  : undefined
                              }
                            />
                          ) : null}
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
