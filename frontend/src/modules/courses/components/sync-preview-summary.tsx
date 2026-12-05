"use client";

import { AlertTriangleIcon, ArrowRightIcon } from "lucide-react";

import type { RpaSyncPreview } from "@/modules/courses/types/rpa-sync";
import {
  buildSyncPreviewSummary,
  formatCourseUnits,
} from "@/modules/courses/utils/sync-preview";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Separator } from "@/shared/components/ui/separator";

type Props = {
  preview: RpaSyncPreview;
};

/**
 * Structured dry-run summary for the SIAS course sync preview modal.
 */
export function SyncPreviewSummary({ preview }: Props) {
  const summary = buildSyncPreviewSummary(preview);

  return (
    <ScrollArea className="max-h-96">
      <div className="space-y-4 py-1 pr-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2">
          <div className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">
              {preview.term.semester} {preview.term.academicYear}
            </span>{" "}
            <span className="font-mono">({preview.term.periodCode})</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tint="chart-2" size="sm">
              {summary.counts.created} new
            </Badge>
            <Badge tint="chart-1" size="sm">
              {summary.counts.updated} updated
            </Badge>
            <Badge variant="muted" size="sm">
              {summary.counts.skipped} skipped
            </Badge>
            {summary.counts.warnings > 0 ? (
              <Badge variant="warning" size="sm">
                {summary.counts.warnings}{" "}
                {summary.counts.warnings === 1 ? "warning" : "warnings"}
              </Badge>
            ) : null}
          </div>
        </div>

        {summary.isEmpty ? (
          <Alert>
            <AlertTitle>No course changes</AlertTitle>
            <AlertDescription>
              No course changes. Applying will still refresh placements,
              rosters, and snapshots.
            </AlertDescription>
          </Alert>
        ) : (
          <div className="space-y-4">
            {preview.coursesToCreate.length > 0 ? (
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    New courses
                  </h4>
                  <span className="text-xs text-muted-foreground">
                    {preview.coursesToCreate.length}
                  </span>
                </div>
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {preview.coursesToCreate.map((course) => (
                    <li
                      key={course.courseCode}
                      className="flex items-baseline justify-between gap-3 px-3 py-2 text-sm"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-xs font-semibold text-foreground">
                          {course.courseCode}
                        </span>{" "}
                        <span className="text-foreground">{course.title}</span>
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        ({formatCourseUnits(course.units)})
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {preview.coursesToUpdate.length > 0 ? (
              <>
                {preview.coursesToCreate.length > 0 ? <Separator /> : null}
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      Updated
                    </h4>
                    <span className="text-xs text-muted-foreground">
                      {preview.coursesToUpdate.length}
                    </span>
                  </div>
                  <ul className="divide-y divide-border rounded-lg border border-border">
                    {preview.coursesToUpdate.map((course) => {
                      const titleChanged =
                        course.previousTitle !== null &&
                        course.previousTitle !== course.title;
                      const unitsChanged =
                        course.previousUnits !== null &&
                        course.previousUnits !== course.units;

                      return (
                        <li
                          key={course.id}
                          className="space-y-1 px-3 py-2 text-sm"
                        >
                          <div className="flex items-baseline justify-between gap-3">
                            <div className="min-w-0">
                              <span className="font-mono text-xs font-semibold text-foreground">
                                {course.courseCode ?? "No code"}
                              </span>{" "}
                              <span className="text-foreground">
                                {course.title}
                              </span>
                            </div>
                            <span className="shrink-0 text-xs text-muted-foreground">
                              ({formatCourseUnits(course.units)})
                            </span>
                          </div>
                          {titleChanged ? (
                            <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                              <span>{course.previousTitle}</span>
                              <ArrowRightIcon
                                className="size-3 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="text-foreground">
                                {course.title}
                              </span>
                            </p>
                          ) : null}
                          {unitsChanged ? (
                            <p className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                              <span>
                                {formatCourseUnits(course.previousUnits)}
                              </span>
                              <ArrowRightIcon
                                className="size-3 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="text-foreground">
                                {formatCourseUnits(course.units)}
                              </span>
                            </p>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              </>
            ) : null}

            {preview.coursesSkippedManual.length > 0 ? (
              <>
                {preview.coursesToCreate.length > 0 ||
                preview.coursesToUpdate.length > 0 ? (
                  <Separator />
                ) : null}
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      Skipped manual edits
                    </h4>
                    <span className="text-xs text-muted-foreground">
                      {preview.coursesSkippedManual.length}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    These course codes already exist, so the sync did not add
                    them.
                  </p>
                  <ul className="divide-y divide-border rounded-lg border border-border">
                    {preview.coursesSkippedManual.map((course) => (
                      <li
                        key={course.id}
                        className="px-3 py-2 text-sm text-muted-foreground"
                      >
                        <span className="font-mono text-xs font-semibold text-foreground">
                          {course.courseCode}
                        </span>{" "}
                        <span>{course.title}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              </>
            ) : null}

            {summary.warnings.length > 0 ? (
              <>
                {preview.coursesToCreate.length > 0 ||
                preview.coursesToUpdate.length > 0 ||
                preview.coursesSkippedManual.length > 0 ? (
                  <Separator />
                ) : null}
                <section className="space-y-2">
                  <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    Warnings
                  </h4>
                  <div className="space-y-2">
                    {summary.warnings.map((warning) => (
                      <Alert key={warning.id}>
                        <AlertTriangleIcon aria-hidden="true" />
                        <AlertDescription>{warning.message}</AlertDescription>
                      </Alert>
                    ))}
                  </div>
                </section>
              </>
            ) : null}
          </div>
        )}
      </div>
    </ScrollArea>
  );
}
