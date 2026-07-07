"use client";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/shared/components/ui/field";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Textarea } from "@/shared/components/ui/textarea";
import { cn, toSafeHeaderCase } from "@/shared/lib/utils";
import type { SyllabusLoopRow } from "@/modules/syllabus/types";

export type LoopPreviewColumn = { name: string; label: string };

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

function PendingPreview({
  pending,
  loopPreviewColumns,
}: {
  pending: string | SyllabusLoopRow[];
  loopPreviewColumns?: LoopPreviewColumn[];
}) {
  if (typeof pending === "string") {
    return (
      <div className="overflow-hidden rounded-md border bg-background">
        <ScrollArea className="h-[min(12rem,42vh)] w-full">
          <pre className="min-w-0 whitespace-pre-wrap break-words p-3 pb-4 text-xs leading-relaxed">
            {pending || "(empty)"}
          </pre>
        </ScrollArea>
      </div>
    );
  }
  if (pending.length === 0) {
    return <p className="text-xs text-muted-foreground">No entries suggested.</p>;
  }
  const header =
    pending.length === 1
      ? "1 suggested entry"
      : `${pending.length} suggested entries`;
  const singleColumn =
    loopPreviewColumns?.length === 1 &&
    pending.every((row) => nonEmptyValues(row).length <= 1);
  return (
    <div className="overflow-hidden rounded-md border bg-background">
      <div className="border-b bg-muted/40 px-3 py-2">
        <p className="text-xs font-medium text-muted-foreground">{header}</p>
      </div>
      <ScrollArea className="h-[min(22rem,50vh)] w-full">
        <div className="p-3 pb-4 pe-2">
          <PendingLoopList
            rows={pending}
            loopPreviewColumns={loopPreviewColumns}
            singleColumn={singleColumn}
          />
        </div>
      </ScrollArea>
    </div>
  );
}

function PendingLoopList({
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

function nonEmptyValues(row: SyllabusLoopRow) {
  return Object.values(row).filter((v) => typeof v === "string" && v.trim().length > 0);
}

function primaryLoopCellText(row: SyllabusLoopRow, columns?: LoopPreviewColumn[]) {
  if (columns?.length === 1) {
    const direct = row[columns[0].name];
    if (typeof direct === "string" && direct.trim()) return direct;
  }
  const values = nonEmptyValues(row);
  if (values.length === 1 && typeof values[0] === "string") return values[0];
  const joined = Object.entries(row)
    .filter(([, v]) => typeof v === "string" && String(v).trim())
    .map(([k, v]) => `${toSafeHeaderCase(k)}: ${v}`)
    .join("\n");
  return joined.trim() || "(empty)";
}

function fieldsForPreviewRow(row: SyllabusLoopRow, columns?: LoopPreviewColumn[]) {
  const out: { key: string; label: string }[] = [];
  if (columns?.length) {
    for (const c of columns) out.push({ key: c.name, label: c.label });
  }
  const known = new Set(out.map((x) => x.key));
  for (const key of Object.keys(row).sort()) {
    if (!known.has(key)) out.push({ key, label: toSafeHeaderCase(key) });
  }
  return out;
}

// Re-export cn so it isn't tree-shaken away in case lint warns
export const _cn = cn;
