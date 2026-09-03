"use client";

import { useEffect, useMemo, useState } from "react";
import { useWatch } from "react-hook-form";
import { Table as TableIcon } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { NORMAL_ROW_TYPE } from "@/modules/syllabus/lib/constants";
import { buildEmptyLoopRow } from "@/modules/syllabus/utils/syllabus-contents";
import { cn, toSafeHeaderCase } from "@/shared/utils/utils";
import { ListLoopFields } from "./list-loop-fields";
import { PaginatedLoopFields } from "./paginated-loop-fields";
import { SingleLoopObjectFields } from "./single-loop-object-fields";
import type { SyllabusLoopRow } from "@/modules/syllabus/types/syllabus";
import type { LoopEditorProps, SectionAiBindings, SetSyllabusValue, SyllabusPath } from "@/modules/syllabus/types/syllabus-section";
import { SectionAiDiff } from "./section-ai-diff";

type LoopSectionEditorProps = LoopEditorProps & {
  setValue: SetSyllabusValue;
  sectionAi?: SectionAiBindings;
  hideDescription?: boolean;
  isLockedByOther?: boolean;
  lockedByName?: string;
  isSingleTableSection?: boolean;
  hideTitle?: boolean;
};

export function LoopSectionEditor({
  section,
  control,
  setValue,
  sectionAi,
  hideDescription,
  isLockedByOther = false,
  lockedByName,
  isSingleTableSection = false,
  hideTitle = false,
}: LoopSectionEditorProps) {
  const rowsPath = `contents.${section.id}` as SyllabusPath;
  const watchedRows = useWatch({ control, name: rowsPath });
  const rows = Array.isArray(watchedRows)
    ? (watchedRows as SyllabusLoopRow[])
    : [];
  const fieldNames = useMemo(
    () => section.fields.map((field) => field.name),
    [section.fields],
  );
  const isFixed = typeof section.fixedLength === "number";
  const minLength = section.minLength ?? 0;
  const maxLength = section.maxLength;
  const isSingleFieldLoop = section.fields.length === 1;
  const isPaginatedLoop = !isSingleFieldLoop && (isFixed || rows.length > 1);
  const [viewMode, setViewMode] = useState<"stepper" | "grid">("stepper");

  function setRows(nextRows: SyllabusLoopRow[]) {
    setValue(rowsPath, nextRows, {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: true,
    });
  }

  function buildEmptyRow() {
    return buildEmptyLoopRow(
      fieldNames,
      section.supportsCareWeek ? { rowType: NORMAL_ROW_TYPE } : undefined,
    );
  }

  useEffect(() => {
    if (minLength > 0 && rows.length < minLength) {
      const nextRows = [...rows];
      while (nextRows.length < minLength) {
        nextRows.push(buildEmptyRow());
      }
      setRows(nextRows);
    }
  }, [fieldNames, minLength, rows]);

  function addRow() {
    if (section.hideAddRow) return;
    if (typeof maxLength === "number" && rows.length >= maxLength) return;
    setRows([...rows, buildEmptyRow()]);
  }

  function removeRow(rowIndex: number) {
    if (section.hideAddRow) return;
    if (rows.length <= minLength) return;
    setRows(rows.filter((_, index) => index !== rowIndex));
  }

  const loopContent = (
    <div className={cn("flex flex-col gap-3.5", isLockedByOther && "pointer-events-none opacity-85")}>
      {sectionAi && Array.isArray(sectionAi.pendingForSection) ? (
        <SectionAiDiff
          section={section}
          pending={sectionAi.pendingForSection}
          existing={
            Array.isArray(sectionAi.existingForSection)
              ? sectionAi.existingForSection
              : undefined
          }
          loopPreviewColumns={section.fields
            .filter((field) => !field.locked)
            .map((field) => ({
              name: field.name,
              label: field.label || toSafeHeaderCase(field.name),
            }))}
          anchorColumns={section.fields
            .filter((field) => field.locked)
            .map((field) => ({
              name: field.name,
              label: field.label || toSafeHeaderCase(field.name),
            }))}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          onAccept={sectionAi.onAcceptSectionPending}
          onReject={sectionAi.onRejectSectionPending}
        />
      ) : isSingleFieldLoop ? (
        <ListLoopFields
          section={section}
          control={control}
          rows={rows}
          minLength={minLength}
          maxLength={maxLength}
          onAddRow={addRow}
          onRemoveRow={removeRow}
        />
      ) : isPaginatedLoop ? (
        <PaginatedLoopFields
          section={section}
          control={control}
          rows={rows}
          fixed={isFixed}
          onAddRow={addRow}
          onRemoveRow={removeRow}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
        />
      ) : (
        <SingleLoopObjectFields
          section={section}
          control={control}
          rows={rows}
          onAddRow={addRow}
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
        isLockedByOther && "border-amber-500/30 bg-amber-500/5"
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-3">
        <div className="flex items-center gap-2">
          <TableIcon className="size-4 text-primary shrink-0" />
          <h3 className="text-sm sm:text-base font-bold text-foreground">
            {section.label}
          </h3>
          {isLockedByOther && (
            <Badge
              variant="outline"
              className="h-5 px-1.5 text-[10px] font-semibold border-amber-500/40 text-amber-700 dark:text-amber-400 bg-amber-500/10"
            >
              Locked by {lockedByName || "another instructor"}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isFixed ? (
            <Badge variant="outline" className="text-xs">{section.fixedLength} rows</Badge>
          ) : typeof minLength === "number" && minLength > 0 && typeof maxLength === "number" ? (
            <Badge variant="outline" className="text-xs">{minLength}–{maxLength} rows</Badge>
          ) : minLength > 0 ? (
            <Badge variant="outline" className="text-xs">Minimum {minLength}</Badge>
          ) : null}
        </div>
      </div>
      {loopContent}
    </div>
  );
}
