"use client";

import { Plus, Table as TableIcon, Trash2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { toHeaderCase } from "js-convert-case";
import {
  CanvasEditableCell,
  ColumnLockSegment,
  type CanvasLoopViewProps,
} from "./template-canvas-primitives";

/** VIEW MODE 2: TABLE GRID WITH HORIZONTAL CANVAS */
export function LoopGridView({
  loop,
  items,
  nonSpecialCols,
  lockedColumns,
  activeCellKey,
  fontFamily,
  onActivateCell,
  onDeactivateCell,
  onToggleLoopFieldLock,
  onLoopItemValueChange,
  onAddItem,
  onRemoveItem,
}: CanvasLoopViewProps) {
  return (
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
  );
}
