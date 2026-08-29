"use client";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/utils/utils";
import { Plus, TriangleAlert } from "lucide-react";
import type { TemplateNeedsReviewItem } from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";

/** Filter review items, hiding stale "unmapped-table" flags whose block ended
 *  up mapped (signature variables attach after the flag is raised during
 *  enrichment). Shared by the configure sheet and the upload review step. */
export function filterActionableReviewItems(
  items: TemplateNeedsReviewItem[],
  structure: TemplateStructure,
): TemplateNeedsReviewItem[] {
  const mapped = new Set<string>(
    [
      ...(structure.variables ?? []).map(
        (v) => ((v.source as { blockId?: string } | null | undefined)?.blockId ?? ""),
      ),
      ...(structure.loops ?? []).map(
        (l) => ((l.source as { tableBlockId?: string } | null | undefined)?.tableBlockId ?? ""),
      ),
    ].filter(Boolean),
  );
  return items.filter(
    (item) => item.kind !== "unmapped-table" || !item.blockId || !mapped.has(item.blockId),
  );
}

export type TemplateReviewWarningsProps = {
  items: TemplateNeedsReviewItem[];
  isRemoved: (blockId: string) => boolean;
  onToggleRemoveBlock: (blockId: string) => void;
  onMapLoop: (item: TemplateNeedsReviewItem) => void;
};

export function TemplateReviewWarnings({
  items,
  isRemoved,
  onToggleRemoveBlock,
  onMapLoop,
}: TemplateReviewWarningsProps) {
  if (!items.length) return null;

  return (
    <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 shrink-0">
      <div className="flex items-center gap-2 text-sm font-medium text-amber-700 dark:text-amber-400">
        <TriangleAlert className="size-4 shrink-0" />
        Review detected mapping issues
      </div>
      <ul className="mt-1.5 space-y-1.5 max-h-36 overflow-y-auto">
        {items.map((item, idx) => {
          const canRemove =
            item.kind === "unmapped-table" && Boolean(item.blockId);
          const removed = canRemove ? isRemoved(item.blockId as string) : false;
          return (
            <li
              key={`${item.kind}-${item.blockId ?? "x"}-${idx}`}
              className="flex items-start gap-2 text-xs text-muted-foreground"
            >
              <Badge
                variant="outline"
                className="h-4 px-1 text-[10px] uppercase tracking-wide shrink-0 mt-px"
              >
                {item.kind.replace(/-/g, " ")}
              </Badge>
              <span className="min-w-0 flex-1">{item.message}</span>
              {canRemove ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  {removed ? (
                    <Badge className="h-4 px-1 text-[10px] bg-destructive/15 text-destructive border-destructive/30">
                      removed
                    </Badge>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className={cn(
                      "h-6 px-2 text-[11px]",
                      removed &&
                        "border-destructive/40 text-destructive hover:bg-destructive/10",
                    )}
                    onClick={() => onToggleRemoveBlock(item.blockId as string)}
                  >
                    {removed ? "Undo removal" : "Remove block"}
                  </Button>
                  {!removed ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 px-2 text-[11px] gap-1"
                      onClick={() => onMapLoop(item)}
                    >
                      <Plus className="size-3" />
                      Map as loop
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
