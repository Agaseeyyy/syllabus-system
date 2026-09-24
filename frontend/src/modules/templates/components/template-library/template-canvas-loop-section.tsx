"use client";

import type { Dispatch, SetStateAction } from "react";
import {
  Bot,
  Layers,
  LayoutGrid,
  Table as TableIcon,
} from "lucide-react";
import { cn, isTableLabelRedundant } from "@/shared/utils/utils";
import { toHeaderCase } from "js-convert-case";
import type { TemplateDocumentSection } from "@/modules/templates/utils/template-document-sections";
import { CanvasTableOptionsMenu, type CanvasLoopViewProps } from "./template-canvas-primitives";
import { LoopGridView } from "./loop-grid-view";
import { LoopStepperView } from "./loop-stepper-view";

type CanvasLoop = TemplateDocumentSection["loops"][number];

interface TemplateCanvasLoopSectionProps {
  loop: CanvasLoop;
  sectionTitle: string;
  isSingleTableSection: boolean;
  items: Record<string, unknown>[];
  loopViewModes: Record<string, "grid" | "stepper">;
  setLoopViewModes: Dispatch<SetStateAction<Record<string, "grid" | "stepper">>>;
  loopActiveIndex: Record<string, number>;
  setLoopActiveIndex: Dispatch<SetStateAction<Record<string, number>>>;
  activeCellKey: string | null;
  onActivateCell: (key: string) => void;
  onDeactivateCell: () => void;
  fontFamily?: string;
  onToggleLoopFieldLock: (loopName: string, fieldName: string, locked: boolean) => void;
  onLoopItemValueChange: (
    loopName: string,
    itemPath: number[],
    fieldName: string,
    value: string,
  ) => void;
  onAddItem: (loopName: string, parentPath?: number[]) => void;
  onRemoveItem: (loopName: string, path: number[]) => void;
  onLoopAiPromptHintChange?: (loopName: string, promptHint: string) => void;
  onReclassifyLoopToVariable?: (loopName: string) => void;
  onReclassifyLoopToStatic?: (loopName: string) => void;
  onSpotClassifyLoop?: (loopName: string) => void;
  onRemoveLoop?: (loopName: string) => void;
  spotClassifyingBlockId?: string | null;
}

export function TemplateCanvasLoopSection({
  loop,
  sectionTitle,
  isSingleTableSection,
  items,
  loopViewModes,
  setLoopViewModes,
  loopActiveIndex,
  setLoopActiveIndex,
  activeCellKey,
  onActivateCell,
  onDeactivateCell,
  fontFamily,
  onToggleLoopFieldLock,
  onLoopItemValueChange,
  onAddItem,
  onRemoveItem,
  onLoopAiPromptHintChange,
  onReclassifyLoopToVariable,
  onReclassifyLoopToStatic,
  onSpotClassifyLoop,
  onRemoveLoop,
  spotClassifyingBlockId,
}: TemplateCanvasLoopSectionProps) {
  const isAiEnabled = loop.aiConfig?.enabled !== false;
  const nonSpecialCols = (loop.fields ?? []).filter(
    (f) => !f.name.startsWith("show_"),
  );
  const lockedColumns = nonSpecialCols.filter((f) => f.locked);
  const editableColumns = nonSpecialCols.filter((f) => !f.locked);
  const viewMode = loopViewModes[loop.name] ?? "stepper";
  const activeRowIndex = Math.min(
    Math.max(0, loopActiveIndex[loop.name] ?? 0),
    Math.max(0, items.length - 1)
  );

  const isRedundant = isTableLabelRedundant(
    sectionTitle,
    loop.label || toHeaderCase(loop.name),
    loop.name,
    isSingleTableSection
  );

  const viewProps = {
    loop,
    items,
    nonSpecialCols,
    lockedColumns,
    editableColumns,
    activeRowIndex,
    activeCellKey,
    fontFamily,
    setLoopActiveIndex,
    onActivateCell,
    onDeactivateCell,
    onToggleLoopFieldLock,
    onLoopItemValueChange,
    onAddItem,
    onRemoveItem,
  } satisfies CanvasLoopViewProps;

  return (
    <div
      className={cn(
        "flex flex-col gap-3.5",
        !isRedundant &&
          "rounded-lg border border-border/80 bg-card/60 p-4 shadow-2xs"
      )}
    >
      {/* Table Title, View Switcher & Options (Only rendered when not redundant) */}
      {!isRedundant && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-3">
          <div className="flex items-center gap-2.5">
            <TableIcon className="size-4 text-primary shrink-0" />
            <h3 className="text-base font-bold text-foreground">
              {loop.label || toHeaderCase(loop.name)}
            </h3>
          </div>

          <div className="flex items-center gap-2">
            {/* View Switcher: Focus Stepper vs Grid */}
            <div className="inline-flex items-center rounded-md border border-input bg-muted/40 p-0.5 text-xs select-none">
              <button
                type="button"
                onClick={() =>
                  setLoopViewModes((prev) => ({
                    ...prev,
                    [loop.name]: "stepper",
                  }))
                }
                className={cn(
                  "flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium transition-all cursor-pointer",
                  viewMode === "stepper"
                    ? "bg-background text-foreground shadow-2xs font-semibold"
                    : "text-muted-foreground hover:text-foreground",
                )}
                title="Focus Stepper Card View"
              >
                <Layers className="size-3" />
                <span>Focus Card</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setLoopViewModes((prev) => ({
                    ...prev,
                    [loop.name]: "grid",
                  }))
                }
                className={cn(
                  "flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium transition-all cursor-pointer",
                  viewMode === "grid"
                    ? "bg-background text-foreground shadow-2xs font-semibold"
                    : "text-muted-foreground hover:text-foreground",
                )}
                title="Table Grid View"
              >
                <LayoutGrid className="size-3" />
                <span>Grid</span>
              </button>
            </div>

            <CanvasTableOptionsMenu
              loopName={loop.name}
              disabled={Boolean(spotClassifyingBlockId)}
              onSpotClassifyLoop={onSpotClassifyLoop}
              onReclassifyLoopToVariable={onReclassifyLoopToVariable}
              onReclassifyLoopToStatic={onReclassifyLoopToStatic}
              onRemoveLoop={onRemoveLoop}
            />
          </div>
        </div>
      )}

      {/* Table AI Prompt Hint Bar (when enabled) */}
      {isAiEnabled && onLoopAiPromptHintChange && (
        <div className="flex items-center gap-2 rounded-md border border-dashed border-primary/30 bg-primary/5 px-3 py-1.5 text-xs">
          <Bot className="size-3.5 text-primary shrink-0" />
          <span className="text-xs font-medium text-primary shrink-0">Table AI Prompt:</span>
          <input
            type="text"
            value={loop.aiConfig?.promptHint ?? ""}
            onChange={(e) => onLoopAiPromptHintChange(loop.name, e.target.value)}
            placeholder="Instructions for AI table generation (e.g. Generate 18-week topic schedule with contact hours)..."
            className="flex-1 rounded border border-border/80 bg-background px-2 py-1 text-xs text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
          />
        </div>
      )}

      {viewMode === "stepper" ? (
        <LoopStepperView {...viewProps} />
      ) : (
        <LoopGridView {...viewProps} />
      )}
    </div>
  );
}
