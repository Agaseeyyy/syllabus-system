"use client";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import type { StructureDiff } from "@/modules/templates/utils/structure-diff";

interface StructureDiffBannerProps {
  diff: StructureDiff;
  onDismiss: () => void;
}

/**
 * Post-re-analysis summary strip: how many fields were retained, added, or
 * removed by the fresh AI classification, with dismissible badges naming the
 * added/removed entries.
 */
export function StructureDiffBanner({ diff, onDismiss }: StructureDiffBannerProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-sky-500/10 dark:bg-sky-500/15 border-sky-500/30 px-4 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-2 text-sky-950 dark:text-sky-200">
        <span className="font-semibold">Re-analysis Diff:</span>
        <span>
          {diff.matched.length} retained · {diff.added.length} added · {diff.removed.length} removed
        </span>
        {diff.added.length > 0 && (
          <span className="flex items-center gap-1">
            <span className="font-medium text-emerald-700 dark:text-emerald-400">Added:</span>
            {diff.added.map((a) => (
              <Badge
                key={`added-${a.kind}-${a.name}`}
                variant="outline"
                className="h-5 px-1.5 text-xs border-emerald-500/40 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10"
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
                className="h-5 px-1.5 text-xs border-destructive/40 text-destructive bg-destructive/10"
              >
                {r.name}
              </Badge>
            ))}
          </span>
        )}
      </div>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-6 px-2 text-xs text-sky-950 dark:text-sky-200 hover:bg-sky-500/20 cursor-pointer"
        onClick={onDismiss}
      >
        Dismiss
      </Button>
    </div>
  );
}
