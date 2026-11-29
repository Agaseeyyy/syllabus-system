"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useWatch } from "react-hook-form";
import { Lock, Table as TableIcon, Unlock } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { NORMAL_ROW_TYPE } from "@/modules/syllabus/lib/constants";
import { buildEmptyLoopRow } from "@/modules/syllabus/utils/loop-rows";
import { cn, toSafeHeaderCase } from "@/shared/utils/utils";
import { ListLoopFields } from "./list-loop-fields";
import { PaginatedLoopFields } from "./paginated-loop-fields";
import { SingleLoopObjectFields } from "./single-loop-object-fields";
import type { LoopRowFocusRequest } from "@/modules/syllabus/types/editor";
import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";
import type { SyllabusChoiceCatalog } from "@/modules/syllabus/types/syllabus";
import type { LoopEditorProps, SectionAiBindings, SetSyllabusValue, SyllabusPath } from "@/modules/syllabus/types/syllabus-section";
import { SectionAiDiff } from "./section-ai-diff";
import { isAiEditableTemplateField } from "@syllabus-system/shared";
import { hasAiContentChanges } from "@/modules/syllabus/utils/ai-field-content";

type LoopSectionEditorProps = LoopEditorProps & {
  setValue: SetSyllabusValue;
  sectionAi?: SectionAiBindings;
  isLockedByOther?: boolean;
  lockedByName?: string;
  isSingleTableSection?: boolean;
  hideTitle?: boolean;
  readOnly?: boolean;
  choiceCatalogs?: SyllabusChoiceCatalog[];
  focusRequest?: LoopRowFocusRequest;
  onFocusRequestHandled?: (nonce: number) => void;
};

export function LoopSectionEditor({
  section,
  control,
  setValue,
  sectionAi,
  isLockedByOther = false,
  lockedByName,
  isSingleTableSection = false,
  hideTitle = false,
  readOnly = false,
  choiceCatalogs,
  focusRequest,
  onFocusRequestHandled,
}: LoopSectionEditorProps) {
  const rowsPath = `contents.${section.id}` as SyllabusPath;
  const watchedRows = useWatch({ control, name: rowsPath });
  const rows = useMemo(
    () =>
      Array.isArray(watchedRows)
        ? (watchedRows as SyllabusLoopRow[])
        : [],
    [watchedRows],
  );
  const fieldNames = useMemo(
    () => section.fields.map((field) => field.name),
    [section.fields],
  );
  const isFixed = typeof section.fixedLength === "number";
  const minLength = section.minLength ?? 0;
  const maxLength = section.maxLength;
  const isSingleFieldLoop = section.fields.length === 1;
  const isPaginatedLoop = !isSingleFieldLoop && (isFixed || rows.length > 0);
  const isGradingSection = /grading/i.test(`${section.id} ${section.label}`);
  const [viewMode, setViewMode] = useState<"stepper" | "grid">("stepper");
  const [showLockedFields, setShowLockedFields] = useState(() => isGradingSection || section.fields.every((field) => field.locked) && section.fields.some((field) => !!field.valueSource));
  const hasLockedFields = section.fields.some((field) => field.locked);
  const editorSection = readOnly ? { ...section, fields: section.fields.map((field) => ({ ...field, locked: true })) } : section;
  const visibleFieldNames = useMemo(() => {
    if (readOnly || !hasLockedFields || showLockedFields) return undefined;
    return section.fields
      .filter((field) => !field.locked)
      .map((field) => field.name);
  }, [hasLockedFields, section.fields, showLockedFields, readOnly]);

  const setRows = useCallback(
    (nextRows: SyllabusLoopRow[]) => {
      setValue(rowsPath, nextRows, {
        shouldDirty: true,
        shouldTouch: true,
        shouldValidate: true,
      });
    },
    [rowsPath, setValue],
  );

  const buildEmptyRow = useCallback(
    () =>
      buildEmptyLoopRow(
        fieldNames,
        section.supportsCareWeek ? { rowType: NORMAL_ROW_TYPE } : undefined,
      ),
    [fieldNames, section.supportsCareWeek],
  );

  useEffect(() => {
    if (minLength > 0 && rows.length < minLength) {
      const nextRows = [...rows];
      while (nextRows.length < minLength) {
        nextRows.push(buildEmptyRow());
      }
      setRows(nextRows);
    }
  }, [buildEmptyRow, fieldNames, minLength, rows, setRows]);

  function addRow() {
    if (readOnly) return;
    if (section.hideAddRow) return;
    if (typeof maxLength === "number" && rows.length >= maxLength) return;
    setRows([...rows, buildEmptyRow()]);
  }

  function removeRow(rowIndex: number) {
    if (readOnly) return;
    if (section.hideAddRow) return;
    if (rows.length <= minLength) return;
    setRows(rows.filter((_, index) => index !== rowIndex));
  }

  const lockFieldsToggle = hasLockedFields ? (
    <Button
      type="button"
      size="sm"
      variant={showLockedFields ? "outline" : "ghost"}
      onClick={() => setShowLockedFields((v) => !v)}
      className="cursor-pointer"
      aria-pressed={showLockedFields}
      title={showLockedFields ? "Hide locked fields" : "Show locked fields"}
    >
      {showLockedFields ? (
        <Unlock className="size-3.5" />
      ) : (
        <Lock className="size-3.5" />
      )}
      <span>{showLockedFields ? "Hide locked" : "Show locked"}</span>
    </Button>
  ) : null;

  const loopContent = (
    <div className={cn("flex flex-col gap-3.5", isLockedByOther && "pointer-events-none opacity-85")}>
      {sectionAi && Array.isArray(sectionAi.pendingForSection) && hasAiContentChanges(rows, sectionAi.pendingForSection,
        section.fields.filter(field => isAiEditableTemplateField(field)).map(field => field.name)) ? (
        <SectionAiDiff
          section={section}
          pending={sectionAi.pendingForSection}
          existing={rows}
          loopPreviewColumns={section.fields
            .filter((field) => isAiEditableTemplateField(field))
            .map((field) => ({
              name: field.name,
              defaultAlignment: field.defaultAlignment,
              label: field.label || toSafeHeaderCase(field.name),
            }))}
          anchorColumns={isGradingSection
            ? []
            : section.fields
                .filter((field) => !isAiEditableTemplateField(field))
                .map((field) => ({
                  name: field.name,
                  defaultAlignment: field.defaultAlignment,
                  label: field.label || toSafeHeaderCase(field.name),
                }))}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          onAccept={sectionAi.onAcceptSectionPending}
          onReject={sectionAi.onRejectSectionPending}
          onReviewField={sectionAi.onReviewFieldPending}
          disabled={sectionAi.isApplyingSuggestion}
          fieldReviewDisabledHint={sectionAi.fieldReviewDisabledHint}
          linkedReview={sectionAi.linkedReview}
          reviewedFields={sectionAi.reviewedFields}
          operations={sectionAi.operations}
          focusRequest={focusRequest}
          onFocusRequestHandled={onFocusRequestHandled}
        />
      ) : isSingleFieldLoop ? (
        <ListLoopFields
          section={editorSection}
          control={control}
          rows={rows}
          choiceCatalogs={choiceCatalogs}
          choiceDisabled={readOnly || isLockedByOther}
          minLength={minLength}
          maxLength={maxLength}
          onAddRow={addRow}
          onRemoveRow={removeRow}
        />
      ) : isPaginatedLoop ? (
        <PaginatedLoopFields
          section={editorSection}
          control={control}
          rows={rows}
          fixed={isFixed}
          onAddRow={addRow}
          onRemoveRow={removeRow}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          visibleFieldNames={visibleFieldNames}
          extraControls={lockFieldsToggle}
          choiceCatalogs={choiceCatalogs}
          choiceDisabled={readOnly || isLockedByOther}
          focusRequest={focusRequest}
          onFocusRequestHandled={onFocusRequestHandled}
        />
      ) : (
        <SingleLoopObjectFields
          section={editorSection}
          control={control}
          rows={rows}
          onAddRow={addRow}
          visibleFieldNames={visibleFieldNames}
          choiceCatalogs={choiceCatalogs}
          choiceDisabled={readOnly || isLockedByOther}
        />
      )}
    </div>
  );

  if (isSingleTableSection || hideTitle) {
    return (
      <div className={cn("flex flex-col gap-3.5", isLockedByOther && "opacity-90")}>
        {loopContent}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex flex-col gap-3.5 rounded-lg border border-border/80 bg-card/60 p-4 shadow-2xs transition-colors",
        isLockedByOther && "border-warning/30 bg-warning/5"
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-3">
        <div className="flex items-center gap-2">
          <TableIcon className="size-4 shrink-0" />
          <h3 className="text-sm sm:text-base font-bold text-foreground">
            {section.label}
          </h3>
          {isLockedByOther && (
            <Badge variant="outline" size="sm" semibold tint="chart-3">
              Locked by {lockedByName || "another instructor"}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isFixed ? (
            <Badge variant="outline">{section.fixedLength} rows</Badge>
          ) : typeof minLength === "number" && minLength > 0 && typeof maxLength === "number" ? (
            <Badge variant="outline">{minLength}–{maxLength} rows</Badge>
          ) : minLength > 0 ? (
            <Badge variant="outline">Minimum {minLength}</Badge>
          ) : null}
        </div>
      </div>
      {loopContent}
    </div>
  );
}
