"use client";

import {
  ANNOTATION_DIMENSIONS,
  annotationColorClass,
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
    }))
    : ANNOTATION_DIMENSIONS.map(dimension => ({
      key: dimension.key as string,
      label: dimension.label,
      name: dimension.name,
      color: annotationDimensionColor(dimension),
    }));
  const coverage = computeAnnotationCoverage(contents, rows);
  if (!coverage.hasContent) return null;

  const { counts } = coverage;
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  if (total === 0) return null;

  const colourKey = rows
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
      {rows.map((dimension, index) => (
        <span key={dimension.key} className="inline-flex items-center gap-1">
          {index > 0 ? <span aria-hidden>·</span> : null}
          <span
            aria-hidden
            title={`${dimension.label}: ${dimension.name}`}
            className={`size-2 shrink-0 rounded-full ring-1 ring-black/20 ${annotationColorClass(dimension.color)}`}
          />
          <span>
            {dimension.label} <span className="tabular-nums">{counts[dimension.key] ?? 0}</span>
          </span>
        </span>
      ))}
    </div>
  );
}
