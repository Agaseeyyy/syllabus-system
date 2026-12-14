import { useState, type CSSProperties, type Ref } from "react";
import { Controller } from "react-hook-form";
import { Lock, Pencil, Plus, Trash2 } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { TableRow } from "@/shared/components/ui/table";
import { RichTextEditor } from "@/shared/components/forms/rich-text-editor";
import { useTemplateFont } from "@/shared/components/forms/template-font-context";
import { useAnnotationDimensions } from "@/shared/components/forms/annotation-dimensions-context";
import { cleanHtmlForDisplay } from "@/shared/utils/rich-text";
import { withAnnotationPaletteClasses } from "@syllabus-system/shared";
import { cn, toSafeHeaderCase } from "@/shared/utils/utils";
import { CareWeekToggle } from "./care-week-toggle/care-week-toggle";
import { CARE_WEEK_FIELDS, CARE_WEEK_ROW_TYPE } from "@/modules/syllabus/lib/constants";
import type { LoopRowsProps, SyllabusPath } from "@/modules/syllabus/types/syllabus-section";
import { ChoiceListFieldEditor } from "./choice-list-field-editor";
import { getChoiceCatalogKey, isEditableAutofillField } from "@syllabus-system/shared";
import { TopicSdgField } from "./topic-sdg-field";

type PaginatedLoopGridProps = LoopRowsProps & {
  fixed: boolean;
  onAddRow: () => void;
  onRemoveRow: (rowIndex: number) => void;
  atRowCap: boolean;
  visibleFieldNames?: string[];
  activeRowIndex?: number;
  focusRowRef?: Ref<HTMLTableRowElement>;
  highlightRowIndex?: number | null;
};

// The all-rows table view of a loop section. It owns its own cell-editing state
// (which cell is open) and drives the form through Controller, so it needs only
// the section data and the add/remove callbacks from the parent stepper host.
export function PaginatedLoopGrid({
  section,
  control,
  rows,
  fixed,
  onAddRow,
  onRemoveRow,
  atRowCap,
  visibleFieldNames,
  activeRowIndex,
  focusRowRef,
  highlightRowIndex,
  choiceCatalogs = [],
  choiceDisabled = false,
}: PaginatedLoopGridProps) {
  const [activeCellKey, setActiveCellKey] = useState<string | null>(null);
  const fontFamily = useTemplateFont();
  const annotationDimensions = useAnnotationDimensions();
  const nonSpecialCols = section.fields.filter(
    (col) =>
      !col.name.startsWith("_")
      && col.name !== "row_type"
      && (!visibleFieldNames || visibleFieldNames.includes(col.name)),
  );

  return (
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
                  <th key={col.name} className="px-3 py-2.5 min-w-55">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-foreground font-semibold">
                        {col.label || toSafeHeaderCase(col.name)}
                      </span>
                      {isEditableAutofillField(col) && <Badge variant="outline" size="xs">Auto-filled</Badge>}
                      {isColLocked && (
                        <Badge variant="muted" size="xs" normal>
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
              const rowIsCareWeek = section.supportsCareWeek && rType === CARE_WEEK_ROW_TYPE;

              return (
                <TableRow
                  key={`row-${rowIndex}`}
                  ref={rowIndex === activeRowIndex ? focusRowRef : undefined}
                  data-state={rowIndex === activeRowIndex ? "selected" : undefined}
                  data-loop-focus-highlight={rowIndex === highlightRowIndex ? "true" : undefined}
                  aria-current={rowIndex === activeRowIndex ? "true" : undefined}
                  className="group/row"
                >
                  <td className="w-10 px-2.5 py-2 text-center font-mono text-xs text-muted-foreground/60 align-top pt-2.5">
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
                    const isCareWeekHidden = rowIsCareWeek && !CARE_WEEK_FIELDS.includes(col.name);
                    const name = `contents.${section.id}.${rowIndex}.${col.name}` as SyllabusPath;
                    const cellKey = `${rowIndex}-${col.name}`;
                    const isEditing = activeCellKey === cellKey;

                    if (isCareWeekHidden) {
                      return (
                        <td key={`${rowIndex}-${col.name}`} className="px-3 py-1.5 align-top">
                          <div className="px-2 py-1 text-xs text-muted-foreground/50 italic">
                            Not applicable (Care Week)
                          </div>
                        </td>
                      );
                    }

                    return (
                      <td key={`${rowIndex}-${col.name}`} className="px-3 py-1.5 align-top"
                        style={col.defaultAlignment ? ({ "--field-text-align": col.defaultAlignment } as CSSProperties) : undefined}>
                        <Controller
                          name={name}
                          control={control}
                          render={({ field }) => {
                            const val = String(field.value ?? "");
                            if (section.topicContentField === col.name) return <TopicSdgField value={val} onChange={field.onChange}
                              defaultAlignment={col.defaultAlignment}
                              hideFieldLabel
                              label={col.label || toSafeHeaderCase(col.name)} sectionId={section.id} rowIndex={rowIndex} control={control}
                              catalog={choiceCatalogs.find(item => item.key === "sdg")}
                              disabled={choiceDisabled || isColLocked && !isEditableAutofillField(col)} />;
                            const catalogKey = getChoiceCatalogKey(col) ?? "";
                            const choiceCatalog = col.valueSource === "choice"
                              ? choiceCatalogs.find((catalog) => catalog.key === catalogKey)
                              : undefined;

                            if (choiceCatalog) {
                              return (
                                <ChoiceListFieldEditor
                                  value={val}
                                  catalog={choiceCatalog}
                                  label={`${col.label || toSafeHeaderCase(col.name)} · Row ${rowIndex + 1}`}
                                  onChange={field.onChange}
                                  disabled={choiceDisabled}
                                />
                              );
                            }

                            if (col.valueSource === "choice") {
                              return (
                                <div className="rounded-md border border-dashed px-2.5 py-2 text-xs text-muted-foreground">
                                  {val || "Template content"}
                                  <p className="mt-1">No active list options. Template content remains in use.</p>
                                </div>
                              );
                            }

                            if (isColLocked) {
                              return (
                                <div className="px-2.5 py-1.5 rounded bg-muted/30 border border-border/40 text-xs text-muted-foreground">
                                  {val ? (
                                    <div
                                      className="rich-text-content text-xs text-foreground [&_p]:m-0 [&_p]:leading-relaxed keep-empty-line font-(family-name:--rich-font) [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline overflow-x-auto max-w-full"
                                      style={fontFamily ? ({ "--rich-font": fontFamily } as CSSProperties) : undefined}
                                      dangerouslySetInnerHTML={{
                                        __html: withAnnotationPaletteClasses(cleanHtmlForDisplay(val), annotationDimensions),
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
                                    defaultAlignment={col.defaultAlignment}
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
                                  !val && "text-muted-foreground/60 italic text-xs",
                                )}
                                title="Click to edit"
                              >
                                {val ? (
                                  <div
                                    className="rich-text-content text-xs text-foreground [&_p]:m-0 [&_p]:leading-relaxed keep-empty-line font-(family-name:--rich-font) [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4 [&_u]:underline flex-1 min-w-0 overflow-x-auto"
                                    style={fontFamily ? ({ "--rich-font": fontFamily } as CSSProperties) : undefined}
                                    dangerouslySetInnerHTML={{
                                      __html: withAnnotationPaletteClasses(cleanHtmlForDisplay(val), annotationDimensions),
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
                        variant="quiet-destructive"
                        size="icon-xs"
                        reveal
                        onClick={() => onRemoveRow(rowIndex)}
                        disabled={rows.length <= (section.minLength ?? 0)}
                        className="size-7"
                        title="Remove Row"
                        aria-label={`Remove row ${rowIndex + 1}`}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </td>
                  )}
                </TableRow>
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
            className="cursor-pointer"
          >
            <Plus className="size-3.5 text-primary" />
            <span>Add Row</span>
          </Button>
        </div>
      )}
    </div>
  );
}
