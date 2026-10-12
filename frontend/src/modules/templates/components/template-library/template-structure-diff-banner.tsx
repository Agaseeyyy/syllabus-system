"use client";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import type { StructureDiff } from "@/modules/templates/utils/structure-diff";

interface StructureDiffBannerProps {
  diff: StructureDiff;
  reviewed: boolean;
  onMarkReviewed: () => void;
}

/**
 * Post-re-analysis summary: changes staff should review before compiling the
 * new template revision.
 */
export function StructureDiffBanner({ diff, reviewed, onMarkReviewed }: StructureDiffBannerProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-info/10 border-info/30 px-4 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-2 text-info">
        <span className="font-semibold">Review this revision:</span>
        <span>
          {diff.matched.length} retained · {diff.added.length} added · {diff.removed.length} removed
        </span>
        <span className="text-muted-foreground">Review added fields and changed mappings before saving this revision.</span>
        {diff.mappingChanges.length > 0 && (
          <span className="flex flex-wrap items-center gap-1">
            <span className="font-medium">Changed mappings:</span>
            {diff.mappingChanges.map((change, index) => {
              const fieldName = change.currentName || change.previousName;
              const transition = change.status === "removed"
                ? `${change.previousBinding ?? "Unmapped"} → removed`
                : `${change.previousBinding ?? "Unmapped"} → ${change.currentBinding ?? "Unmapped"}`;
              return (
                <Badge
                  key={`mapping-${change.kind}-${change.parentName ?? "field"}-${fieldName}-${index}`}
                  variant="outline"
                  size="sm"
                  title={`${change.parentName ? `${change.parentName} / ` : ""}${fieldName}: ${transition}`}
                >
                  {change.status === "added" ? "Added · " : change.status === "removed" ? "Removed · " : ""}
                  {change.parentName ? `${change.parentName} / ` : ""}{fieldName}: {transition}
                  {change.status === "changed" && change.previousValueSource !== change.currentValueSource && (
                    <> · {change.previousValueSource ?? "No source"} → {change.currentValueSource ?? "No source"}</>
                  )}
                </Badge>
              );
            })}
          </span>
        )}
        {diff.added.length > 0 && (
          <span className="flex items-center gap-1">
            <span className="font-medium text-success">Added:</span>
            {diff.added.map((a) => (
              <Badge
                key={`added-${a.kind}-${a.name}`}
                variant="outline"
                size="sm"
                tint="success"
              >
                {a.name}
              </Badge>
            ))}
          </span>
        )}
        {diff.removed.length > 0 && (
          <span className="flex items-center gap-1">
            <span className="font-medium text-destructive">Removed:</span>
            {diff.removed.map((r) => (
              <Badge
                key={`removed-${r.kind}-${r.name}`}
                variant="outline"
                size="sm"
                tint="destructive"
              >
                {r.name}
              </Badge>
            ))}
          </span>
        )}
      </div>

      <Button
        type="button"
        variant={reviewed ? "quiet" : "outline"}
        size="sm"
        className="h-7 shrink-0"
        disabled={reviewed}
        onClick={onMarkReviewed}
      >
        {reviewed ? "Reviewed" : "Mark reviewed"}
      </Button>
    </div>
  );
}
