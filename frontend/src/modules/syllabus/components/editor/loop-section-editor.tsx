import { useEffect, useMemo } from "react";
import { useWatch } from "react-hook-form";

import { Badge } from "@/shared/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { NORMAL_ROW_TYPE } from "@/modules/syllabus/lib/constants";
import { buildEmptyLoopRow } from "@/modules/syllabus/utils/syllabus-contents";
import { toSafeHeaderCase } from "@/shared/utils/utils";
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
};

export function LoopSectionEditor({
  section,
  control,
  setValue,
  sectionAi,
  hideDescription,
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

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <CardTitle>{section.label}</CardTitle>
            {!hideDescription ? (
              <CardDescription>
                {getLoopSectionDescription(
                  isFixed,
                  isSingleFieldLoop,
                  minLength,
                  maxLength,
                  section.hideAddRow,
                )}
              </CardDescription>
            ) : null}
          </div>
          {isFixed ? (
            <Badge variant="outline">{section.fixedLength} rows</Badge>
          ) : typeof minLength === "number" &&
            minLength > 0 &&
            typeof maxLength === "number" ? (
            <Badge variant="outline">
              {minLength}–{maxLength} rows
            </Badge>
          ) : minLength > 0 ? (
            <Badge variant="outline">Minimum {minLength}</Badge>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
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
                label: toSafeHeaderCase(field.name),
              }))}
            anchorColumns={section.fields
              .filter((field) => field.locked)
              .map((field) => ({
                name: field.name,
                label: toSafeHeaderCase(field.name),
              }))}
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
          />
        ) : (
          <SingleLoopObjectFields
            section={section}
            control={control}
            rows={rows}
            onAddRow={addRow}
          />
        )}
      </CardContent>
    </Card>
  );
}

function getLoopSectionDescription(
  isFixed: boolean,
  isSingleFieldLoop: boolean,
  minLength: number,
  maxLength: number | undefined,
  hideAddRow?: boolean,
) {
  if (hideAddRow && !isFixed) {
    return "Use one entry per section. Separate each PO or CO block with a blank line inside the field.";
  }
  if (isFixed) return "Complete every row in this fixed-length list.";
  if (!isSingleFieldLoop) {
    if (typeof maxLength === "number" && minLength > 0) {
      return `Use ${minLength}–${maxLength} rows. Put week or multi-week spans in the duration field (e.g. Week 2 or Weeks 3–4), not in the row labels.`;
    }
    return "Add as many entries as this section needs.";
  }
  return minLength > 0
    ? `Maintain at least ${minLength} entries in this list.`
    : "Add each item as a separate list entry.";
}
