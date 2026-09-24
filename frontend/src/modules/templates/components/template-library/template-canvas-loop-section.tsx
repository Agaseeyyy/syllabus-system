"use client";

import type { Dispatch, SetStateAction } from "react";
import {
  Bot,
  ChevronLeft,
  ChevronRight,
  Layers,
  LayoutGrid,
  Lock,
  Plus,
  Table as TableIcon,
  Trash2,
  Unlock,
} from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { cn, isTableLabelRedundant } from "@/shared/utils/utils";
import { toHeaderCase } from "js-convert-case";
import type { TemplateDocumentSection } from "@/modules/templates/utils/template-document-sections";
import {
  CanvasEditableCell,
  CanvasTableOptionsMenu,
} from "./template-canvas-primitives";

type CanvasLoop = TemplateDocumentSection["loops"][number];
type CanvasLoopColumn = NonNullable<CanvasLoop["fields"]>[number];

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

/** Segmented Fixed/Editable control shown in a loop column header. */
function ColumnLockSegment({
  col,
  onToggle,
}: {
  col: CanvasLoopColumn;
  onToggle: (locked: boolean) => void;
}) {
  const isColLocked = Boolean(col.locked);
  return (
    <div
      role="radiogroup"
      aria-label={`${col.label || col.name} lock status`}
      className="inline-flex items-center rounded-md border border-input bg-background p-0.5 shadow-2xs text-xs font-normal select-none shrink-0"
    >
      <button
        type="button"
        role="radio"
        aria-checked={isColLocked}
        onClick={() => onToggle(true)}
        className={cn(
          "flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium transition-all cursor-pointer",
          isColLocked
            ? "bg-primary text-primary-foreground shadow-xs font-semibold"
            : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
        )}
        title="Lock column as fixed institutional content"
      >
        <Lock className="size-2.5" />
        <span>Fixed</span>
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={!isColLocked}
        onClick={() => onToggle(false)}
        className={cn(
          "flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium transition-all cursor-pointer",
          !isColLocked
            ? "bg-muted text-foreground font-semibold border border-border/50"
            : "text-muted-foreground hover:text-foreground hover:bg-muted/60",
        )}
        title="Make column editable by faculty during syllabus creation"
      >
        <Unlock className="size-2.5" />
        <span>Editable</span>
      </button>
    </div>
  );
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

      {/* VIEW MODE 1: FOCUS STEPPER CARD (Apple HIG / Typeform Style) */}
      {viewMode === "stepper" ? (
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
      ) : (
        /* VIEW MODE 2: TABLE GRID WITH HORIZONTAL CANVAS */
        <div className="flex flex-col gap-2.5 pt-1">
          <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-2xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b bg-muted/40 text-muted-foreground font-semibold">
                  <th className="w-10 px-2.5 py-2.5 text-center">#</th>
                  {nonSpecialCols.map((col) => (
                    <th key={col.name} className="px-3 py-2.5 min-w-[240px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-foreground font-semibold">
                          {col.label || toHeaderCase(col.name)}
                        </span>
                        <ColumnLockSegment
                          col={col}
                          onToggle={(locked) => onToggleLoopFieldLock(loop.name, col.name, locked)}
                        />
                      </div>
                    </th>
                  ))}
                  {lockedColumns.length > 0 && (
                    <th className="w-16 px-2 py-2.5 text-center">Action</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {lockedColumns.length > 0 ? (
                  <>
                    {items.map((rowItem, rowIndex) => (
                      <tr key={`row-${rowIndex}`} className="group/row hover:bg-muted/25 transition-colors">
                        <td className="w-10 px-2.5 py-2 text-center font-mono text-xs text-muted-foreground/60 align-top pt-2.5">
                          {rowIndex + 1}
                        </td>
                        {nonSpecialCols.map((col) => {
                          const isColLocked = Boolean(col.locked);
                          const val = (rowItem[col.name] as string) || "";
                          const cellKey = `${loop.name}-${rowIndex}-${col.name}`;

                          return (
                            <td key={`${rowIndex}-${col.name}`} className="px-3 py-1.5 align-top">
                              {isColLocked ? (
                                <CanvasEditableCell
                                  value={val}
                                  isActive={activeCellKey === cellKey}
                                  onActivate={() => onActivateCell(cellKey)}
                                  onDeactivate={onDeactivateCell}
                                  onChange={(v) =>
                                    onLoopItemValueChange(loop.name, [rowIndex], col.name, v)
                                  }
                                  fontFamily={fontFamily}
                                  cellClassName="group/cell min-h-8 px-2.5 py-1.5 rounded-md cursor-pointer transition-all duration-150 flex items-start justify-between gap-2 border border-transparent hover:border-border/60 hover:bg-muted/40"
                                  contentClassName="rich-text-content text-xs text-foreground [&_p]:m-0 [&_p]:leading-relaxed [&_p:empty]:min-h-[1.25em] [&_p:empty]:before:content-['\00a0'] [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline overflow-x-auto max-w-full"
                                  emptyHintClassName="flex items-center gap-1.5 opacity-70"
                                  pencilClassName="size-3"
                                  emptyText={`Click to enter ${col.label || col.name}...`}
                                  editorClassName="min-h-8 bg-background border-0"
                                  editorPlaceholder={`Enter ${col.label || col.name}...`}
                                  editorFieldLabel={`${col.label || toHeaderCase(col.name)} (Row ${rowIndex + 1})`}
                                />
                              ) : (
                                <div className="px-2.5 py-1.5 rounded bg-muted/30 border border-dashed border-border/60 text-xs text-muted-foreground italic">
                                  Faculty editable
                                </div>
                              )}
                            </td>
                          );
                        })}
                        <td className="px-2 py-1.5 text-center align-top pt-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => onRemoveItem(loop.name, [rowIndex])}
                            className="size-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer opacity-0 group-hover/row:opacity-100 transition-opacity"
                            title="Remove Row"
                            aria-label={`Remove row ${rowIndex + 1}`}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                    {items.length === 0 && (
                      <tr>
                        <td
                          colSpan={nonSpecialCols.length + 2}
                          className="p-4 text-center text-xs text-muted-foreground"
                        >
                          No fixed rows configured. Click &quot;Add Fixed Row&quot; below to define institutional template rows.
                        </td>
                      </tr>
                    )}
                  </>
                ) : (
                  <tr>
                    <td
                      colSpan={nonSpecialCols.length + 1}
                      className="p-6 text-center text-xs text-muted-foreground"
                    >
                      <div className="flex flex-col items-center justify-center gap-1.5 py-2">
                        <TableIcon className="size-5 text-muted-foreground/60" />
                        <p className="font-semibold text-foreground">
                          Dynamic Table (Populated by Faculty)
                        </p>
                        <p className="text-muted-foreground text-xs max-w-md">
                          All columns are editable. Instructors will author table rows during syllabus drafting. Switch any column to <strong>Fixed</strong> above to configure institutional template rows.
                        </p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between">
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
                  <p>Set at least one column to Fixed above to add institutional rows.</p>
                </TooltipContent>
              </Tooltip>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onAddItem(loop.name)}
                className="h-8 px-3 text-xs font-medium cursor-pointer gap-1.5 shadow-2xs"
              >
                <Plus className="size-3.5 text-primary" />
                <span>Add Fixed Row</span>
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
