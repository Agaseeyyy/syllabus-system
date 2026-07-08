"use client";

import { toSafeHeaderCase } from "@/shared/lib/utils";
import {
  fieldsForPreviewRow,
  primaryLoopCellText,
  type LoopPreviewColumn,
} from "@/modules/syllabus/lib/helpers/ai-suggestion-preview";
import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";

export function PendingLoopList({
  rows,
  loopPreviewColumns,
  singleColumn,
}: {
  rows: SyllabusLoopRow[];
  loopPreviewColumns?: LoopPreviewColumn[];
  singleColumn: boolean;
}) {
  if (singleColumn) {
    return (
      <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed">
        {rows.map((row, index) => (
          <li key={index} className="break-words whitespace-pre-wrap">
            {primaryLoopCellText(row, loopPreviewColumns)}
          </li>
        ))}
      </ol>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((row, index) => (
        <li key={index} className="rounded-md border border-border bg-muted/30 p-3 text-sm">
          <p className="mb-2 text-xs font-medium text-muted-foreground">Entry {index + 1}</p>
          <dl className="space-y-2">
            {fieldsForPreviewRow(row, loopPreviewColumns).map(({ key, label }) => (
              <div key={key}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="break-words whitespace-pre-wrap">
                  {toSafeHeaderCase(String(row[key]) ?? "").trim() || "—"}
                </dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ul>
  );
}
