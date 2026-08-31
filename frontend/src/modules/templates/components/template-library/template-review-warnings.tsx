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
  onKeepStatic?: (blockId: string) => void;
  onMakeVariable?: (blockId: string) => void;
  onSpotClassify?: (item: TemplateNeedsReviewItem) => void;
  spotClassifyingBlockId?: string | null;
};

export function TemplateReviewWarnings({
  items,
  isRemoved,
  onToggleRemoveBlock,
  onMapLoop,
  onKeepStatic,
  onMakeVariable,
  onSpotClassify,
  spotClassifyingBlockId,
}: TemplateReviewWarningsProps) {
  if (!items.length) return null;

  return (
    <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2.5 shrink-0">
      <div className="flex items-center gap-2 text-sm font-medium text-amber-700 dark:text-amber-400">
        <TriangleAlert className="size-4 shrink-0" />
        Unmapped Table Detected
      </div>
      <p className="text-xs text-muted-foreground mt-0.5 mb-2">
        Choose how to handle this table in your syllabus: keep it static, convert it into an editable field, or configure it as a dynamic table.
      </p>
      <ul className="space-y-2 max-h-48 overflow-y-auto pr-1">
        {items.map((item, idx) => {
          const blockId = item.blockId as string | undefined;
          const removed = blockId ? isRemoved(blockId) : false;
          const isClassifying = Boolean(blockId && spotClassifyingBlockId === blockId);

          return (
            <li
              key={`${item.kind}-${blockId ?? "x"}-${idx}`}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 rounded-md bg-background/60 border border-border/50 text-xs"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <Badge
                  variant="outline"
                  className="h-4 px-1 text-[10px] uppercase tracking-wide shrink-0"
                >
                  {item.kind.replace(/-/g, " ")}
                </Badge>
                <span className="min-w-0 font-medium text-foreground truncate" title={item.message}>
                  {item.message}
                </span>
              </div>

              {blockId ? (
                <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                  {removed ? (
                    <Badge className="h-5 px-1.5 text-[10px] bg-destructive/15 text-destructive border-destructive/30">
                      removed
                    </Badge>
                  ) : null}

                  {onSpotClassify && !removed ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isClassifying}
                      className="h-6 px-2 text-[11px] gap-1 border-primary/30 text-primary hover:bg-primary/10"
                      onClick={() => onSpotClassify(item)}
                      title="Analyze this table with AI to suggest the best configuration"
                    >
                      {isClassifying ? (
                        <>
                          <span className="size-2.5 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                          <span>Detecting...</span>
                        </>
                      ) : (
                        <>
                          <span>✨ Auto-Detect</span>
                        </>
                      )}
                    </Button>
                  ) : null}

                  {onKeepStatic && !removed ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 px-2 text-[11px] hover:bg-muted"
                      onClick={() => onKeepStatic(blockId)}
                      title="Keep table exactly as original boilerplate in the document"
                    >
                      Keep Static
                    </Button>
                  ) : null}

                  {onMakeVariable && !removed ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 px-2 text-[11px] hover:bg-muted"
                      onClick={() => onMakeVariable(blockId)}
                      title="Replace table with a single custom editable document field"
                    >
                      Convert to Field
                    </Button>
                  ) : null}

                  {!removed ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 px-2 text-[11px] gap-1 hover:bg-muted"
                      onClick={() => onMapLoop(item)}
                      title="Configure repeating rows and columns for this table"
                    >
                      <Plus className="size-3" />
                      Map as Table
                    </Button>
                  ) : null}

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className={cn(
                      "h-6 px-1.5 text-[11px] text-muted-foreground hover:text-destructive",
                      removed && "text-destructive font-medium",
                    )}
                    onClick={() => onToggleRemoveBlock(blockId)}
                    title={removed ? "Restore table block" : "Delete table from generated document"}
                  >
                    {removed ? "Undo remove" : "Remove"}
                  </Button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
