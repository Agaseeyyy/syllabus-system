"use client";

import {
  ANNOTATION_DIMENSIONS,
  annotationSwatchClass,
  annotationDimensionColor,
  computeAnnotationCoverage,
  getAnnotationPaletteEntry,
  mergeAnnotationDimensions,
  type AnnotationDimensionConfig,
} from "@syllabus-system/shared";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import type { SyllabusContents } from "@/shared/types/syllabus";

/**
 * Read-only highlight coverage for the review detail. Informational only: it
 * never blocks approval and renders nothing for an empty draft. It lives in the
 * Review Status footer (not the header subtitle) so it stays visible at 390px.
 * Counts come from the configured dimensions when supplied, so custom
 * dimensions appear with their own colour; otherwise the three built-ins.
 */
export function AnnotationCoverageSummary({
  contents,
  dimensions,
}: {
  contents: SyllabusContents | null | undefined;
  dimensions?: AnnotationDimensionConfig[];
}) {
  const configured = dimensions?.length ? mergeAnnotationDimensions(dimensions) : null;
  const rows = configured
    ? configured.map(dimension => ({
      key: dimension.key,
      label: dimension.label,
      name: dimension.name,
      color: annotationDimensionColor(dimension),
      enabled: dimension.enabled !== false,
    }))
    : ANNOTATION_DIMENSIONS.map(dimension => ({
      key: dimension.key as string,
      label: dimension.label,
      name: dimension.name,
      color: annotationDimensionColor(dimension),
      enabled: true,
    }));
  const coverage = computeAnnotationCoverage(contents, rows);
  if (!coverage.hasContent) return null;

  const { counts, orphans } = coverage;
  // The legend shows what the document can actually carry: an enabled dimension
  // always appears (so a zero count stays visible), while a disabled one appears
  // only when it still holds marks placed before it was switched off.
  const legendRows = rows.filter(row => row.enabled || (counts[row.key] ?? 0) > 0);
  // A mark can outlive the dimension that placed it (the chair deleted it, or the
  // mark predates a settings change). It is still on the page, so it is listed by
  // its key in light gray rather than dropped from the counts.
  const orphanRows = Object.entries(orphans)
    .filter(([, count]) => count > 0)
    .map(([key, count]) => ({
      key,
      label: key.toUpperCase(),
      name: `${key.toUpperCase()} (not in the configured highlights)`,
      color: "lightGray",
      enabled: true,
      count,
    }));
  const entries = [
    ...legendRows.map(row => ({ ...row, count: counts[row.key] ?? 0 })),
    ...orphanRows,
  ];
  const total = entries.reduce((sum, row) => sum + row.count, 0);
  if (total === 0) return null;

  const colourKey = entries
    .map(dimension => `${(getAnnotationPaletteEntry(dimension.color)?.label ?? dimension.color).toLowerCase()} = ${dimension.label}`)
    .join(", ");

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0} className="font-medium text-foreground/80 underline decoration-dotted underline-offset-2">
            Highlights
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={6}>
          Colour key: {colourKey}. Counts are the marks the
          instructor or the assistant placed; they never block approval.
        </TooltipContent>
      </Tooltip>
      {entries.map((dimension, index) => (
        <span key={dimension.key} className="inline-flex items-center gap-1">
          {index > 0 ? <span aria-hidden>·</span> : null}
          <span
            aria-hidden
            title={`${dimension.label}: ${dimension.name}`}
            className={`size-2 shrink-0 rounded-full ring-1 ring-black/20 ${annotationSwatchClass(dimension.color)}`}
          />
          <span>
            {dimension.label} <span className="tabular-nums">{dimension.count}</span>
          </span>
        </span>
      ))}
    </div>
  );
}
