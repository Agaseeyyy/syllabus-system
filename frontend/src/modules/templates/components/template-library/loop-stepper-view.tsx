"use client";

import {
  ChevronLeft,
  ChevronRight,
  Lock,
  Plus,
  Table as TableIcon,
  Trash2,
} from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { cn } from "@/shared/utils/utils";
import { toHeaderCase } from "js-convert-case";
import {
  CanvasEditableCell,
  ColumnLockSegment,
  type CanvasLoopViewProps,
} from "./template-canvas-primitives";

/** VIEW MODE 1: FOCUS STEPPER CARD (Apple HIG / Typeform Style) */
export function LoopStepperView({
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
}: CanvasLoopViewProps) {
  return (
    <div className="flex flex-col gap-3.5 pt-1">
      {/* Stepper Content */}
      {items.length > 0 ? (
        <>
          {/* Stepper Navigation Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/25 px-4 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-foreground text-xs">
                Row {activeRowIndex + 1} of {items.length}
              </span>
              <Badge variant="outline" className="text-xs px-1.5 py-0">
                {lockedColumns.length} fixed · {editableColumns.length} editable
              </Badge>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={activeRowIndex <= 0}
                onClick={() =>
                  setLoopActiveIndex((prev) => ({
                    ...prev,
                    [loop.name]: Math.max(0, activeRowIndex - 1),
                  }))
                }
                className="h-7 px-2 text-xs font-medium cursor-pointer gap-1"
              >
                <ChevronLeft className="size-3.5" />
                <span className="hidden sm:inline">Prev</span>
              </Button>

              {/* Jump Pills (<= 8 items) or Dropdown (> 8 items) */}
              {items.length <= 8 ? (
                <div className="flex items-center gap-1">
                  {items.map((_, dotIdx) => (
                    <button
                      key={dotIdx}
                      type="button"
                      onClick={() =>
                        setLoopActiveIndex((prev) => ({
                          ...prev,
                          [loop.name]: dotIdx,
                        }))
                      }
                      className={cn(
                        "size-6 rounded text-xs font-medium transition-all cursor-pointer",
                        dotIdx === activeRowIndex
                          ? "bg-primary text-primary-foreground shadow-2xs font-bold"
                          : "text-muted-foreground hover:bg-muted"
                      )}
                    >
                      {dotIdx + 1}
                    </button>
                  ))}
                </div>
              ) : (
                <select
                  value={activeRowIndex}
                  onChange={(e) =>
                    setLoopActiveIndex((prev) => ({
                      ...prev,
                      [loop.name]: Number(e.target.value),
                    }))
                  }
                  className="h-7 rounded border border-input bg-background px-2 text-xs text-foreground cursor-pointer font-medium"
                >
                  {items.map((_, optIdx) => (
                    <option key={optIdx} value={optIdx}>
                      Row {optIdx + 1} of {items.length}
                    </option>
                  ))}
                </select>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={activeRowIndex >= items.length - 1}
                onClick={() =>
                  setLoopActiveIndex((prev) => ({
                    ...prev,
                    [loop.name]: Math.min(items.length - 1, activeRowIndex + 1),
                  }))
                }
                className="h-7 px-2 text-xs font-medium cursor-pointer gap-1"
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight className="size-3.5" />
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => {
                  onRemoveItem(loop.name, [activeRowIndex]);
                  if (activeRowIndex >= items.length - 1) {
                    setLoopActiveIndex((prev) => ({
                      ...prev,
                      [loop.name]: Math.max(0, items.length - 2),
                    }));
                  }
                }}
                className="size-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer ml-1"
                title="Delete this entry"
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          </div>

          {/* Active Row Fields - Responsive 2/3-Column Bento Grid */}
          <div className="grid grid-cols-1 @lg:grid-cols-2 @3xl:grid-cols-3 gap-3.5">
            {nonSpecialCols.map((col) => {
              const isColLocked = Boolean(col.locked);
              const currentRow = items[activeRowIndex] || {};
              const val = (currentRow[col.name] as string) || "";
              const cellKey = `${loop.name}-${activeRowIndex}-${col.name}`;
              const hasTable = val.includes("<table");

              return (
                <div
                  key={col.name}
                  className={cn(
                    "@container/card flex flex-col gap-2 rounded-lg border border-border/70 p-3.5 bg-card/60 transition-colors shadow-2xs col-span-1 min-w-0 max-w-full overflow-hidden",
                    hasTable && "col-span-full md:col-span-2 lg:col-span-3",
                    isColLocked && "border-primary/20 bg-card"
                  )}
                >
                  {/* Field Header inside the Card with direct Lock Toggle — stacks under the controls when the card is narrow */}
                  <div className="flex flex-col gap-2 border-b border-border/40 pb-2 @sm/card:flex-row @sm/card:items-center @sm/card:justify-between">
                    <label className="text-xs font-semibold text-foreground truncate min-w-0 flex-1">
                      {col.label || toHeaderCase(col.name)}
                    </label>
                    <ColumnLockSegment
                      col={col}
                      onToggle={(locked) => onToggleLoopFieldLock(loop.name, col.name, locked)}
                    />
                  </div>

                  {/* Field Value with Click-to-Edit */}
                  {isColLocked ? (
                    <CanvasEditableCell
                      value={val}
                      isActive={activeCellKey === cellKey}
                      onActivate={() => onActivateCell(cellKey)}
                      onDeactivate={onDeactivateCell}
                      onChange={(v) =>
                        onLoopItemValueChange(loop.name, [activeRowIndex], col.name, v)
                      }
                      fontFamily={fontFamily}
                      cellClassName="group/cell min-h-14 px-3 py-2 rounded-md cursor-pointer transition-all duration-150 flex items-start justify-between gap-2 border border-border/40 hover:border-border hover:bg-muted/40"
                      contentClassName="rich-text-content text-xs text-foreground [&_p]:m-0 [&_p]:leading-relaxed [&_p:empty]:min-h-[1.25em] [&_p:empty]:before:content-['\00a0'] [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline overflow-x-auto max-w-full"
                      emptyHintClassName="flex items-center gap-1.5 opacity-70"
                      pencilClassName="size-3"
                      emptyText={`Click to enter ${col.label || col.name}...`}
                      editorClassName="min-h-14 bg-background border-0"
                      editorPlaceholder={`Enter institutional ${col.label || col.name}...`}
                      editorFieldLabel={`${col.label || toHeaderCase(col.name)} (Row ${activeRowIndex + 1})`}
                    />
                  ) : (
                    <div className="p-3 rounded-md bg-muted/20 border border-dashed border-border/60 text-xs text-muted-foreground italic flex items-center justify-between">
                      <span>Faculty will author this field during syllabus creation.</span>
                      <span className="text-xs text-muted-foreground/80 not-italic font-medium">Editable</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Stepper Footer Action */}
          <div className="flex items-center justify-between pt-1">
            {lockedColumns.length === 0 ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-block cursor-not-allowed">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled
                      className="h-8 px-3 text-xs font-medium gap-1.5 shadow-2xs pointer-events-none opacity-50"
                    >
                      <Plus className="size-3.5 text-primary" />
                      <span>Add Fixed Row</span>
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="top">
                  <p>Set at least one column to Fixed before adding institutional entries.</p>
                </TooltipContent>
              </Tooltip>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  onAddItem(loop.name);
                  setLoopActiveIndex((prev) => ({ ...prev, [loop.name]: items.length }));
                }}
                className="h-8 px-3 text-xs font-medium cursor-pointer gap-1.5 shadow-2xs"
              >
                <Plus className="size-3.5 text-primary" />
                <span>Add Fixed Row</span>
              </Button>
            )}
          </div>
        </>
      ) : lockedColumns.length > 0 ? (
        /* When columns are locked but 0 entries exist */
        <div className="rounded-lg border border-dashed border-border/80 bg-card/40 p-8 flex flex-col items-center justify-center text-center gap-3">
          <TableIcon className="size-6 text-muted-foreground/60" />
          <div className="flex flex-col gap-1">
            <p className="font-semibold text-foreground text-xs">No fixed rows configured</p>
            <p className="text-muted-foreground text-xs max-w-md">
              Click &quot;Add Fixed Row&quot; to define institutional template rows for the fixed columns in this table.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              onAddItem(loop.name);
              setLoopActiveIndex((prev) => ({ ...prev, [loop.name]: 0 }));
            }}
            className="mt-1 h-8 px-3 text-xs font-medium cursor-pointer gap-1.5 shadow-2xs"
          >
            <Plus className="size-3.5 text-primary" />
            <span>Add Fixed Row</span>
          </Button>
        </div>
      ) : (
        /* Dynamic Table: When ALL columns are editable */
        <div className="rounded-lg border border-dashed border-border/80 bg-card/40 p-6 flex flex-col items-center justify-center text-center gap-3">
          <TableIcon className="size-5 text-muted-foreground/60" />
          <div className="flex flex-col gap-1">
            <p className="font-semibold text-foreground text-xs">
              Dynamic Table (Populated by Faculty)
            </p>
            <p className="text-muted-foreground text-xs max-w-md">
              All columns are editable. Instructors will author table rows during syllabus drafting. To define institutional template rows, set any column to <strong>Fixed</strong> below:
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1 max-w-2xl">
            {nonSpecialCols.map((col) => (
              <div
                key={col.name}
                className="inline-flex items-center gap-2 rounded-md border border-border/60 bg-background px-2.5 py-1 text-xs shadow-2xs"
              >
                <span className="font-medium text-foreground text-xs truncate max-w-[150px]" title={col.label || col.name}>
                  {col.label || toHeaderCase(col.name)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onToggleLoopFieldLock(loop.name, col.name, true);
                    if (items.length === 0) {
                      onAddItem(loop.name);
                    }
                  }}
                  className="flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium bg-muted hover:bg-primary hover:text-primary-foreground text-muted-foreground transition-all cursor-pointer"
                  title="Click to lock column as Fixed and add a template entry"
                >
                  <Lock className="size-2.5" />
                  <span>Make Fixed</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
