import { useEffect, useMemo } from "react";
import { useWatch } from "react-hook-form";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { buildEmptyLoopRow } from "@/utils/syllabus.utils";
import { ListLoopFields } from "./list-loop-fields";
import { PaginatedLoopFields } from "./paginated-loop-fields";
import { SingleLoopObjectFields } from "./single-loop-object-fields";
import type { SyllabusLoopRow } from "../../types";
import type { LoopEditorProps, SetSyllabusValue, SyllabusPath } from "./types";

type LoopSectionEditorProps = LoopEditorProps & {
  setValue: SetSyllabusValue;
};

export function LoopSectionEditor({
  section,
  control,
  setValue,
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
  const isSingleFieldLoop = section.fields.length === 1;
  const isPaginatedLoop = !isSingleFieldLoop && (isFixed || rows.length > 1);

  function setRows(nextRows: SyllabusLoopRow[]) {
    setValue(rowsPath, nextRows, {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: true,
    });
  }

  useEffect(() => {
    if (minLength > 0 && rows.length < minLength) {
      const nextRows = [...rows];
      while (nextRows.length < minLength) {
        nextRows.push(buildEmptyLoopRow(fieldNames));
      }
      setRows(nextRows);
    }
  }, [fieldNames, minLength, rows]);

  function addRow() {
    setRows([...rows, buildEmptyLoopRow(fieldNames)]);
  }

  function removeRow(rowIndex: number) {
    if (rows.length <= minLength) return;
    setRows(rows.filter((_, index) => index !== rowIndex));
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <CardTitle>{section.label}</CardTitle>
            <CardDescription>
              {getLoopSectionDescription(isFixed, isSingleFieldLoop, minLength)}
            </CardDescription>
          </div>
          {isFixed ? (
            <Badge variant="outline">{section.fixedLength} weeks</Badge>
          ) : minLength > 0 ? (
            <Badge variant="outline">Minimum {minLength}</Badge>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {isSingleFieldLoop ? (
          <ListLoopFields
            section={section}
            control={control}
            rows={rows}
            minLength={minLength}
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
) {
  if (isFixed) return "Complete the scheduled weeks.";
  if (!isSingleFieldLoop) return "Add as many entries as this section needs.";
  return minLength > 0
    ? `Maintain at least ${minLength} entries in this list.`
    : "Add each item as a separate list entry.";
}
