import type {
  RpaSyncPreview,
  RpaSyncReport,
} from "@/modules/courses/types/rpa-sync";

export type SyncPreviewWarning = {
  id: "ambiguous" | "protected" | "failed-instructors" | "duplicates";
  message: string;
};

export type SyncPreviewSummaryData = {
  protectedSyllabusCount: number;
  warnings: SyncPreviewWarning[];
  isEmpty: boolean;
  counts: {
    created: number;
    updated: number;
    skipped: number;
    warnings: number;
  };
};

/**
 * Derive warning messages and summary counts for a SIAS sync preview.
 */
export function buildSyncPreviewSummary(
  preview: RpaSyncPreview,
  reportDuplicates?: RpaSyncReport["duplicateCourses"],
): SyncPreviewSummaryData {
  const protectedSyllabusCount = preview.protectedSyllabi.reduce(
    (total, entry) => total + entry.syllabi.length,
    0,
  );

  const warnings: SyncPreviewWarning[] = [];

  if (preview.ambiguousCourses.length > 0) {
    warnings.push({
      id: "ambiguous",
      message: `${preview.ambiguousCourses.length} course codes match more than one catalog row and will be skipped.`,
    });
  }

  if (protectedSyllabusCount > 0) {
    warnings.push({
      id: "protected",
      message: `${protectedSyllabusCount} submitted or approved syllabi use courses whose title or units will change. Their stored contents are frozen; the catalog update will not rewrite them.`,
    });
  }

  if (preview.failedInstructors.length > 0) {
    warnings.push({
      id: "failed-instructors",
      message: `${preview.failedInstructors.length} instructor loads failed; those courses were not refreshed.`,
    });
  }

  const duplicateCount =
    reportDuplicates?.length ?? preview.stats.duplicateCourses ?? 0;
  if (duplicateCount > 0) {
    warnings.push({
      id: "duplicates",
      message: `${duplicateCount} duplicate course codes were detected and skipped.`,
    });
  }

  const isEmpty =
    preview.coursesToCreate.length === 0 &&
    preview.coursesToUpdate.length === 0 &&
    preview.coursesSkippedManual.length === 0 &&
    warnings.length === 0;

  return {
    protectedSyllabusCount,
    warnings,
    isEmpty,
    counts: {
      created: preview.coursesToCreate.length,
      updated: preview.coursesToUpdate.length,
      skipped: preview.coursesSkippedManual.length,
      warnings: warnings.length,
    },
  };
}

/**
 * Format course unit counts for compact preview rows.
 */
export function formatCourseUnits(units: number | null): string {
  if (units === null) return "units unspecified";
  return `${units} ${units === 1 ? "unit" : "units"}`;
}

/**
 * Detect backend errors indicating that the preview token has expired.
 */
export function isExpiredPreviewError(message: string): boolean {
  return /expired/i.test(message);
}
