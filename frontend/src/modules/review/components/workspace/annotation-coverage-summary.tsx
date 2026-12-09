"use client";

import { ANNOTATION_DIMENSIONS, computeAnnotationCoverage } from "@syllabus-system/shared";

import type { SyllabusContents } from "@/shared/types/syllabus";

/**
 * Read-only SDG/GAD/AI coverage for the review detail. Informational only: it
 * never blocks approval and renders nothing for an empty draft. It lives in the
 * Review Status footer (not the header subtitle) so it stays visible at 390px.
 */
export function AnnotationCoverageSummary({
  contents,
}: {
  contents: SyllabusContents | null | undefined;
}) {
  const coverage = computeAnnotationCoverage(contents);
  if (!coverage.hasContent) return null;

  const { counts } = coverage;
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <span className="font-medium text-foreground/80">Highlights</span>
      {total === 0 ? (
        <span>none yet</span>
      ) : (
        ANNOTATION_DIMENSIONS.map((dimension, index) => (
          <span key={dimension.key} className="inline-flex items-center gap-1">
            {index > 0 ? <span aria-hidden>·</span> : null}
            <span aria-hidden className={`size-2 shrink-0 rounded-full ${dimension.cssClass}`} />
            <span>
              {dimension.label} <span className="tabular-nums">{counts[dimension.key]}</span>
            </span>
          </span>
        ))
      )}
    </div>
  );
}
