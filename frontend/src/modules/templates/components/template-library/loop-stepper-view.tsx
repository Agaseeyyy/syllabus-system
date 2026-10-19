"use client";

import { Lock, Plus, Table as TableIcon } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/utils/utils";
import { toHeaderCase } from "js-convert-case";
import {
  CanvasEditableCell,
  ColumnLockSegment,
  type CanvasLoopViewProps,
} from "./template-canvas-primitives";
import { TemplateChoiceListSelect } from "./template-choice-list-select";
import { getChoiceCatalogKey } from "@syllabus-system/shared";

/** VIEW MODE 1: FOCUS STEPPER CARD (Apple HIG / Typeform Style) */
export function LoopStepperView({
  loop,
  cellPlaceholder,
  selectionLists,
  onLoopFieldChoiceCatalogChange,
  items,
  nonSpecialCols,
  lockedColumns,
  activeRowIndex,
  activeCellKey,
  fontFamily,
  setLoopActiveIndex,
  onActivateCell,
  onDeactivateCell,
  onToggleLoopFieldLock,
  onLoopItemValueChange,
  onAddItem,
}: CanvasLoopViewProps) {
  return (
    <div className="flex flex-col gap-3.5 pt-1">
      {/* Stepper Content */}
      {items.length > 0 ? (
        <>
          {/* Active Row Fields - Responsive 2/3-Column Bento Grid */}
          <div className="@container w-full">
            <div className="grid grid-cols-1 @lg:grid-cols-2 @3xl:grid-cols-3 gap-3.5">
            {nonSpecialCols.map((col) => {
              const isColLocked = Boolean(col.locked);
              const currentRow = items[activeRowIndex] || {};
              const val = (currentRow[col.name] as string) || "";
              const cellKey = `${loop.name}-${activeRowIndex}-${col.name}`;
              const hasTable = val.includes("<table");
              const choiceCatalog = col.valueSource === "choice"
                ? selectionLists.find((item) => item.key === (getChoiceCatalogKey(col) ?? ""))
                : undefined;

              return (
                <div
                  key={col.name}
                  className={cn(
                    "@container/card flex flex-col gap-2 rounded-lg border border-border/70 p-3.5 bg-card/60 transition-colors shadow-2xs col-span-1 min-w-0 max-w-full overflow-hidden",
                    hasTable && "col-span-full md:col-span-2 lg:col-span-3",
                    isColLocked && "border-primary/20 bg-card",
                  )}
                >
                  {/* Field Header inside the Card with direct Lock Toggle — stacks under the controls when the card is narrow */}
                  <div className="flex flex-col gap-2 border-b border-border/40 pb-2">
                    <label className="text-xs font-semibold text-foreground whitespace-normal break-words min-w-0">
                      {col.label || toHeaderCase(col.name)}
                    </label>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <ColumnLockSegment
                        col={col}
                        onToggle={(locked) => onToggleLoopFieldLock(loop.name, col.name, locked)}
                      />
                      <TemplateChoiceListSelect
                        fieldName={col.label || toHeaderCase(col.name)}
                        binding={col.binding}
                        valueSource={col.valueSource}
                        catalogKey={col.choiceCatalogKey}
                        selectionLists={selectionLists}
                        onChange={(key) => onLoopFieldChoiceCatalogChange(loop.name, col.name, key)}
                      />
                    </div>
                  </div>

                  {/* Field Value with Click-to-Edit */}
                  {cellPlaceholder ? (
                    <div className="rounded-md border border-dashed border-border bg-muted/20 p-3 text-xs text-muted-foreground">
                      {cellPlaceholder(activeRowIndex, col)}
                    </div>
                  ) : col.valueSource === "choice" ? (
                    <div className="rounded-md border border-primary/15 bg-primary/5 p-3 text-xs">
                      <span className="font-medium">Mapped to {choiceCatalog?.label ?? col.choiceCatalogKey ?? "a selection list"}.</span>
                      <p className="mt-1 text-muted-foreground">Instructors choose the aligned values per topic row.</p>
                    </div>
                  ) : col.valueSource === "program" ? (
                    <div className="rounded-md border border-primary/15 bg-primary/5 p-3 text-xs text-muted-foreground">
                      Filled from the selected program’s standards.
                    </div>
                  ) : isColLocked ? (
                    <CanvasEditableCell
                      defaultAlignment={col.defaultAlignment}
                      value={val}
                      isActive={activeCellKey === cellKey}
                      onActivate={() => onActivateCell(cellKey)}
                      onDeactivate={onDeactivateCell}
                      onChange={(v) =>
                        onLoopItemValueChange(loop.name, [activeRowIndex], col.name, v)
                      }
                      fontFamily={fontFamily}
                      cellClassName="group/cell min-h-14 px-3 py-2 rounded-md cursor-pointer transition-all duration-150 flex items-start justify-between gap-2 border border-border/40 hover:border-border hover:bg-muted/40"
                      contentClassName="rich-text-content text-xs text-foreground [&_p]:m-0 [&_p]:leading-relaxed keep-empty-line [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline overflow-x-auto max-w-full"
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
                      <span className="text-xs text-muted-foreground/80 not-italic font-medium">
                        Editable
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
            </div>
          </div>
        </>
      ) : lockedColumns.length > 0 ? (
        /* When columns are locked but 0 entries exist */
        <div className="rounded-lg border border-dashed border-border/80 bg-card/40 p-8 flex flex-col items-center justify-center text-center gap-3">
          <TableIcon className="size-6" />
          <div className="flex flex-col gap-1">
            <p className="font-semibold text-foreground text-xs">No fixed rows configured</p>
            <p className="text-muted-foreground text-xs max-w-md">
              Click &quot;Add Fixed Row&quot; to define institutional template rows for the fixed
              columns in this table.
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
            className="mt-1 h-8 cursor-pointer"
          >
            <Plus className="size-3.5 text-primary" />
            <span>Add Fixed Row</span>
          </Button>
        </div>
      ) : (
        /* Dynamic Table: When ALL columns are editable */
        <div className="rounded-lg border border-dashed border-border/80 bg-card/40 p-6 flex flex-col items-center justify-center text-center gap-3">
          <TableIcon className="size-5" />
          <div className="flex flex-col gap-1">
            <p className="font-semibold text-foreground text-xs">
              Dynamic Table (Populated by Faculty)
            </p>
            <p className="text-muted-foreground text-xs max-w-md">
              All columns are editable. Instructors will author table rows during syllabus drafting.
              To define institutional template rows, set any column to <strong>Fixed</strong> below:
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1 max-w-2xl">
            {nonSpecialCols.map((col) => (
              <div
                key={col.name}
                className="inline-flex items-center gap-2 rounded-md border border-border/60 bg-background px-2.5 py-1 text-xs shadow-2xs"
              >
                <span
                  className="font-medium text-foreground text-xs truncate max-w-37.5"
                  title={col.label || col.name}
                >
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
