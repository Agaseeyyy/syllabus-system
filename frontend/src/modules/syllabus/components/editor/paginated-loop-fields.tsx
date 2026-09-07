import { useEffect, useRef, useState } from "react";
import { Controller } from "react-hook-form";
import { Lock, Pencil, Plus, Trash2 } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Empty, EmptyDescription } from "@/shared/components/ui/empty";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { useTemplateFont } from "@/modules/syllabus/components/editor/template-font-context";
import { cleanHtmlForDisplay } from "@/shared/utils/rich-text";
import { cn, toSafeHeaderCase } from "@/shared/utils/utils";
import {
  buildPageIndices,
  fixedLoopEntryLabel,
  getRowCompletedCount,
  loopRowPositionLine,
} from "@/modules/syllabus/utils/syllabus-section";
import { CareWeekToggle } from "./care-week-toggle/care-week-toggle";
import { FocusCardStepper } from "@/shared/components/workspace/focus-card-stepper";
import { LoopRowFields } from "./loop-row-fields";
import type { LoopRowsProps, SyllabusPath } from "@/modules/syllabus/types/syllabus-section";
import { CARE_WEEK_ROW_TYPE } from "@/modules/syllabus/lib/constants";

type PaginatedLoopFieldsProps = LoopRowsProps & {
  fixed: boolean;
  onAddRow: () => void;
  onRemoveRow: (rowIndex: number) => void;
  viewMode?: "stepper" | "grid";
  onViewModeChange?: (mode: "stepper" | "grid") => void;
};

export function PaginatedLoopFields({
  section,
  control,
  rows,
  fixed,
  onAddRow,
  onRemoveRow,
  viewMode,
  onViewModeChange,
}: PaginatedLoopFieldsProps) {
  const [pageIndex, setPageIndex] = useState(0);
  const [internalShowAll, setInternalShowAll] = useState(false);
  const showAll = viewMode !== undefined ? viewMode === "grid" : internalShowAll;
  const setShowAll = (grid: boolean) => {
    if (onViewModeChange) {
      onViewModeChange(grid ? "grid" : "stepper");
    } else {
      setInternalShowAll(grid);
    }
  };
  const [activeCellKey, setActiveCellKey] = useState<string | null>(null);
  const fontFamily = useTemplateFont();
  const nonSpecialCols = section.fields.filter(
    (col) => !col.name.startsWith("_") && col.name !== "row_type"
  );
  const panelRef = useRef<HTMLDivElement>(null);
  const skipScrollRef = useRef(true);

  const [prevRowCount, setPrevRowCount] = useState(rows.length);
  if (prevRowCount !== rows.length) {
    setPrevRowCount(rows.length);
    setPageIndex((current) =>
      rows.length === 0 ? 0 : Math.min(current, rows.length - 1),
    );
  }

  useEffect(() => {
    if (skipScrollRef.current) {
      skipScrollRef.current = false;
      return;
    }
    panelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [pageIndex]);

  if (rows.length === 0) {
    return (
      <Empty className="min-h-32">
        <EmptyDescription>No rows in this section.</EmptyDescription>
      </Empty>
    );
  }

  const safeIndex = Math.min(pageIndex, rows.length - 1);
  const pageItems = buildPageIndices(safeIndex, rows.length);
  const entryLabel = fixedLoopEntryLabel(section.id, safeIndex);
  const rowType = rows[safeIndex]?.row_type;
  const isCareWeek = section.supportsCareWeek && rowType === CARE_WEEK_ROW_TYPE;
  const CARE_WEEK_FIELDS = ["duration", "course_outcomes"];
  const visibleFieldNames = isCareWeek ? CARE_WEEK_FIELDS : undefined;
  const visibleFieldCount = visibleFieldNames?.length ?? section.fields.length;
  const atRowCap =
    typeof section.maxLength === "number" && rows.length >= section.maxLength;

  return (
    <div className="flex flex-col gap-3 overflow-hidden">
      <FocusCardStepper
        viewMode={showAll ? "grid" : "stepper"}
        onViewModeChange={(m) => setShowAll(m === "grid")}
        activeIndex={safeIndex}
        totalCount={rows.length}
        onNavigate={(idx) => setPageIndex(idx)}
        onAddRow={onAddRow}
        onRemoveRow={onRemoveRow}
        canAddRow={!atRowCap}
        canRemoveRow={!fixed && rows.length > (section.minLength ?? 0)}
        entryLabel={showAll ? `All rows · ${rows.length} rows` : entryLabel}
        statsBadge={
          <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-border/80">
            {getRowCompletedCount(section, rows[safeIndex], visibleFieldNames)}/{visibleFieldCount} fields
          </Badge>
        }
      />

      {showAll ? (
        <div className="flex flex-col gap-2.5 pt-1">
          <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-2xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b bg-muted/40 text-muted-foreground font-semibold">
                  <th className="w-10 px-2.5 py-2.5 text-center">#</th>
                  {section.supportsCareWeek && (
                    <th className="w-32 px-2.5 py-2.5 text-center">Week Type</th>
                  )}
                  {nonSpecialCols.map((col) => {
                    const isColLocked = Boolean(col.locked);
                    return (
                      <th key={col.name} className="px-3 py-2.5 min-w-[220px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-foreground font-semibold">
                            {col.label || toSafeHeaderCase(col.name)}
                          </span>
                          {isColLocked && (
                            <Badge
                              variant="outline"
                              className="h-4 px-1 text-[9px] font-normal border-muted-foreground/30 text-muted-foreground gap-0.5"
                            >
                              <Lock className="size-2" />
                              <span>Fixed</span>
                            </Badge>
                          )}
                        </div>
                      </th>
                    );
                  })}
                  {!fixed && !section.hideAddRow && (
                    <th className="w-16 px-2 py-2.5 text-center">Action</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {rows.map((rowItem, rowIndex) => {
                  const rType = rowItem?.row_type;
                  const rowIsCareWeek =
                    section.supportsCareWeek && rType === CARE_WEEK_ROW_TYPE;

                  return (
                    <tr
                      key={`row-${rowIndex}`}
                      className="group/row hover:bg-muted/25 transition-colors"
                    >
                      <td className="w-10 px-2.5 py-2 text-center font-mono text-[11px] text-muted-foreground/60 align-top pt-2.5">
                        {rowIndex + 1}
                      </td>
                      {section.supportsCareWeek && (
                        <td className="w-32 px-2 py-2 align-top text-center">
                          <CareWeekToggle
                            control={control}
                            sectionId={section.id}
                            rowIndex={rowIndex}
                          />
                        </td>
                      )}
                      {nonSpecialCols.map((col) => {
                        const isColLocked = Boolean(col.locked);
                        const isCareWeekHidden =
                          rowIsCareWeek && !CARE_WEEK_FIELDS.includes(col.name);
                        const name =
                          `contents.${section.id}.${rowIndex}.${col.name}` as SyllabusPath;
                        const cellKey = `${rowIndex}-${col.name}`;
                        const isEditing = activeCellKey === cellKey;

                        if (isCareWeekHidden) {
                          return (
                            <td
                              key={`${rowIndex}-${col.name}`}
                              className="px-3 py-1.5 align-top"
                            >
                              <div className="px-2 py-1 text-[11px] text-muted-foreground/50 italic">
                                Not applicable (Care Week)
                              </div>
                            </td>
                          );
                        }

                        return (
                          <td
                            key={`${rowIndex}-${col.name}`}
                            className="px-3 py-1.5 align-top"
                          >
                            <Controller
                              name={name}
                              control={control}
                              render={({ field }) => {
                                const val = String(field.value ?? "");

                                if (isColLocked) {
                                  return (
                                    <div className="px-2.5 py-1.5 rounded bg-muted/30 border border-border/40 text-xs text-muted-foreground">
                                      {val ? (
                                        <div
                                          className="rich-text-content text-xs text-foreground [&_p]:m-0 [&_p]:leading-relaxed [&_p:empty]:min-h-[1.25em] [&_p:empty]:before:content-['\00a0'] [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline overflow-x-auto max-w-full"
                                          style={fontFamily ? { fontFamily } : undefined}
                                          dangerouslySetInnerHTML={{
                                            __html: cleanHtmlForDisplay(val),
                                          }}
                                        />
                                      ) : (
                                        <span className="italic">Fixed institutional value</span>
                                      )}
                                    </div>
                                  );
                                }

                                if (isEditing || val.includes("<table")) {
                                  return (
                                    <div className="rounded-md ring-2 ring-primary/40 shadow-xs bg-background">
                                      <RichTextEditor
                                        value={val}
                                        onChange={field.onChange}
                                        onBlur={() => {
                                          if (!val.includes("<table")) setActiveCellKey(null);
                                        }}
                                        placeholder={`Enter ${col.label || toSafeHeaderCase(col.name)}...`}
                                        variant="inline"
                                        showToolbar="external"
                                        fieldLabel={`${col.label || toSafeHeaderCase(col.name)} (Row ${rowIndex + 1})`}
                                        autofocus={!val.includes("<table") ? "end" : false}
                                        className="min-h-8 bg-background border-0"
                                      />
                                    </div>
                                  );
                                }

                                return (
                                  <div
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => setActiveCellKey(cellKey)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        setActiveCellKey(cellKey);
                                      }
                                    }}
                                    className={cn(
                                      "group/cell min-h-8 px-2.5 py-1.5 rounded-md cursor-pointer transition-all duration-150 flex items-start justify-between gap-2 border border-transparent hover:border-border/60 hover:bg-muted/40",
                                      !val && "text-muted-foreground/60 italic text-[11px]"
                                    )}
                                    title="Click to edit"
                                  >
                                    {val ? (
                                      <div
                                        className="rich-text-content text-xs text-foreground [&_p]:m-0 [&_p]:leading-relaxed [&_p:empty]:min-h-[1.25em] [&_p:empty]:before:content-['\00a0'] [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline flex-1 min-w-0 overflow-x-auto"
                                        style={fontFamily ? { fontFamily } : undefined}
                                        dangerouslySetInnerHTML={{
                                          __html: cleanHtmlForDisplay(val),
                                        }}
                                      />
                                    ) : (
                                      <span className="flex items-center gap-1.5 opacity-70">
                                        <Pencil className="size-3 shrink-0" />
                                        <span>
                                          Click to enter {col.label || toSafeHeaderCase(col.name)}...
                                        </span>
                                      </span>
                                    )}
                                    <Pencil className="size-3 text-muted-foreground opacity-0 group-hover/cell:opacity-100 shrink-0 transition-opacity mt-0.5" />
                                  </div>
                                );
                              }}
                            />
                          </td>
                        );
                      })}
                      {!fixed && !section.hideAddRow && (
                        <td className="px-2 py-1.5 text-center align-top pt-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => onRemoveRow(rowIndex)}
                            disabled={rows.length <= (section.minLength ?? 0)}
                            className="size-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer opacity-0 group-hover/row:opacity-100 transition-opacity"
                            title="Remove Row"
                            aria-label={`Remove row ${rowIndex + 1}`}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {!fixed && !section.hideAddRow && (
            <div className="flex justify-end pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={atRowCap}
                onClick={onAddRow}
                className="cursor-pointer gap-1.5"
              >
                <Plus className="size-3.5 text-primary" />
                <span>Add Row</span>
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div ref={panelRef} className="flex flex-col gap-3.5 pt-1">
          {section.supportsCareWeek ? (
            <CareWeekToggle
              control={control}
              sectionId={section.id}
              rowIndex={safeIndex}
            />
          ) : null}
          <LoopRowFields
            section={section}
            control={control}
            rowIndex={safeIndex}
            visibleFieldNames={visibleFieldNames}
          />
        </div>
      )}
    </div>
  );
}
