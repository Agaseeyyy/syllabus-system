import { cleanHtmlForDisplay, isHtml } from "@/shared/utils/rich-text";
import { cn } from "@/shared/utils/utils";
import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";
import type { LoopPreviewColumn } from "@/modules/syllabus/utils/ai-suggestion-preview";
import { Check, X } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { comparableAiFieldContent } from "@/modules/syllabus/utils/ai-field-content";
import { hasMarkedSdgAnnotation, removeMarkedSdgAnnotation } from "@syllabus-system/shared";

// Derive an indicator code label from a row's outcome anchor text
// ("PO1: Understand…" -> "PI 1:", "CO2: Analyze…" -> "CI 2:") using the same
// trailing-O -> I convention as the backend prompt rule.
export function deriveIndicatorCode(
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

export function anchorCellText(
  row: SyllabusLoopRow | undefined,
  anchorColumns?: LoopPreviewColumn[],
) {
  if (!row || !anchorColumns?.length) return undefined;
  const parts = anchorColumns
    .map((column) => String(row[column.name] ?? "").trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

export function FieldText({ value }: { value: string }) {
  if (isHtml(value)) {
    return (
      <div
        className="rich-text-content text-xs [&_p]:m-0 [&_p]:leading-relaxed keep-empty-line [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline overflow-x-auto max-w-full [&_table]:w-full [&_table]:border-collapse [&_table]:my-1.5 [&_th]:border [&_th]:border-current [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:font-semibold [&_th]:bg-current/5 [&_td]:border [&_td]:border-current [&_td]:px-2.5 [&_td]:py-1.5"
        dangerouslySetInnerHTML={{ __html: cleanHtmlForDisplay(value) }}
      />
    );
  }
  return (
    <p className="rich-text-content text-xs leading-relaxed whitespace-pre-wrap">{value}</p>
  );
}

/**
 * A pending row with no cells at all is a row the proposal removes. Review
 * surfaces it as an empty suggestion so each cell reads as deleted instead of
 * silently repeating the current value.
 */
export function isRemovedRow(row: SyllabusLoopRow | undefined): boolean {
  return !!row && Object.keys(row).length === 0;
}

export function AiFieldDiff({ current, suggested, onAccept, onReject, disabled, disabledHint, reviewed, code, reviewFormatting }: {
  reviewFormatting?: boolean;
  current: string;
  suggested: string;
  onAccept?: () => void;
  onReject?: () => void;
  disabled?: boolean;
  disabledHint?: string;
  reviewed?: "accept" | "reject";
  code?: string;
}) {
  const hasChanges = comparableAiFieldContent(current, reviewFormatting) !== comparableAiFieldContent(suggested, reviewFormatting);
  if (!hasChanges) return <FieldText value={current || "—"} />;
  if (reviewed) return <div className="flex flex-col gap-2">
    <FieldText value={(reviewed === "accept" ? suggested : current) || "—"} />
    <Badge variant="outline">{reviewed === "accept" ? "Selected" : "Rejected"} · apply section to save</Badge>
  </div>;

  // An SDG-only change means the topic text behind the footer is identical;
  // only the server-rendered SDG footer was added or edited. Show the full
  // suggested value once in a neutral cell and tint just the marked footer, so
  // the change is visible without duplicate blocks, strikethrough or labels.
  // This is presentation-only: the suggested/apply value is intact.
  const currentCore = removeMarkedSdgAnnotation(current);
  const suggestedCore = removeMarkedSdgAnnotation(suggested);
  const coreUnchanged = comparableAiFieldContent(currentCore, reviewFormatting) ===
    comparableAiFieldContent(suggestedCore, reviewFormatting);
  const sdgOnly = hasMarkedSdgAnnotation(suggested) && coreUnchanged;

  if (sdgOnly) {
    return (
      <div
        data-sdg-only-diff="true"
        className="flex flex-col gap-2 rounded-md border border-border bg-muted/25 px-3 py-2 transition-colors [&_[data-sdg-focus]]:rounded [&_[data-sdg-focus]]:bg-success/10 [&_[data-sdg-focus]]:px-2 [&_[data-sdg-focus]]:py-1 [&_[data-sdg-focus]]:ring-1 [&_[data-sdg-focus]]:ring-success/40"
      >
        <FieldText value={suggested || "—"} />
        {onAccept && onReject && !reviewed ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button type="button" size="sm" variant="soft-success" disabled={disabled || Boolean(disabledHint)} onClick={onAccept} title={disabledHint}>
              <Check data-icon="inline-start" />Accept field
            </Button>
            <Button type="button" size="sm" variant="quiet-destructive" disabled={disabled || Boolean(disabledHint)} onClick={onReject} title={disabledHint}>
              <X data-icon="inline-start" />Reject field
            </Button>
          </div>
        ) : null}
        {disabledHint && onAccept && !reviewed ? <p className="text-xs text-muted-foreground">{disabledHint}</p> : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {current ? <DiffRowBlock tone="current" text={current} /> : null}
      <DiffRowBlock tone="suggested" text={suggested || "(Removed)"} code={code} />
      {onAccept && onReject && !reviewed ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button type="button" size="sm" variant="soft-success" disabled={disabled || Boolean(disabledHint)} onClick={onAccept} title={disabledHint}>
            <Check data-icon="inline-start" />Accept field
          </Button>
          <Button type="button" size="sm" variant="quiet-destructive" disabled={disabled || Boolean(disabledHint)} onClick={onReject} title={disabledHint}>
            <X data-icon="inline-start" />Reject field
          </Button>
        </div>
      ) : null}
      {disabledHint && onAccept && !reviewed ? <p className="text-xs text-muted-foreground">{disabledHint}</p> : null}
    </div>
  );
}

export function DiffRowBlock({
  tone,
  text,
  code,
}: {
  tone: "current" | "suggested";
  text: string;
  code?: string;
}) {
  const tones = {
    current: "border-destructive/20 bg-destructive/5 text-destructive/90 line-through decoration-destructive/40",
    suggested: "border-success/25 bg-success/5 text-foreground",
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
            "text-xs font-bold uppercase tracking-wider",
            tone === "current" ? "text-destructive/80" : "text-success"
          )}
        >
          {labels[tone]}
        </span>
        {code ? (
          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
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
export function AnchorContextBlock({ label, text }: { label: string; text: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border/70 bg-muted/30 px-3.5 py-2.5">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      <FieldText value={text} />
    </div>
  );
}
