import { useEffect, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Empty, EmptyDescription } from "@/shared/components/ui/empty";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Separator } from "@/shared/components/ui/separator";
import {
  buildPageIndices,
  fixedLoopEntryLabel,
  getRowCompletedCount,
  loopRowPositionLine,
} from "@/modules/syllabus/utils/syllabus-section";
import { CareWeekToggle } from "./care-week-toggle/care-week-toggle";
import { LoopPagination } from "@/shared/components/pagination/loop-pagination";
import { LoopRowFields } from "./loop-row-fields";
import type { LoopRowsProps } from "@/modules/syllabus/types/syllabus-section";
import { CARE_WEEK_ROW_TYPE } from "@/modules/syllabus/lib/constants";

type PaginatedLoopFieldsProps = LoopRowsProps & {
  fixed: boolean;
  onAddRow: () => void;
  onRemoveRow: (rowIndex: number) => void;
};

export function PaginatedLoopFields({
  section,
  control,
  rows,
  fixed,
  onAddRow,
  onRemoveRow,
}: PaginatedLoopFieldsProps) {
  const [pageIndex, setPageIndex] = useState(0);
  const [showAll, setShowAll] = useState(false);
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
    <div className="flex flex-col gap-0 overflow-hidden rounded-lg border">
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="truncate text-sm font-medium">
            {showAll ? `All entries · ${rows.length} entries` : entryLabel}
          </p>
          <p className="text-xs text-muted-foreground">
            {showAll
              ? `Showing all ${rows.length} entries`
              : loopRowPositionLine(section.id, safeIndex, rows.length)}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Badge variant="secondary" className="w-fit shrink-0">
            {getRowCompletedCount(section, rows[safeIndex], visibleFieldNames)}/
            {visibleFieldCount} fields
          </Badge>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowAll((v) => !v)}
          >
            {showAll ? "Paginated" : "Show all"}
          </Button>
        </div>
      </div>

      <Separator />

      {showAll ? (
        <ScrollArea className="max-h-[70vh]">
          <div className="flex flex-col">
            {rows.map((_, i) => {
              const label = fixedLoopEntryLabel(section.id, i);
              const rType = rows[i]?.row_type;
              const rowIsCareWeek =
                section.supportsCareWeek && rType === CARE_WEEK_ROW_TYPE;
              const vFieldNames = rowIsCareWeek ? CARE_WEEK_FIELDS : undefined;
              return (
                <div key={i} className="flex flex-col gap-4 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium">{label}</p>
                    <Badge variant="secondary" className="w-fit shrink-0">
                      {getRowCompletedCount(section, rows[i], vFieldNames)}/
                      {(vFieldNames?.length ?? section.fields.length)} fields
                    </Badge>
                  </div>
                  {section.supportsCareWeek ? (
                    <CareWeekToggle
                      control={control}
                      sectionId={section.id}
                      rowIndex={i}
                    />
                  ) : null}
                  <LoopRowFields
                    section={section}
                    control={control}
                    rowIndex={i}
                    visibleFieldNames={vFieldNames}
                  />
                  {i < rows.length - 1 ? <Separator /> : null}
                </div>
              );
            })}
          </div>
        </ScrollArea>
      ) : (
        <div ref={panelRef} className="flex flex-col gap-4 p-4">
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

      <Separator />

      <div className="flex flex-col items-stretch gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        {!showAll ? (
          <LoopPagination
            sectionId={section.id}
            safeIndex={safeIndex}
            rowCount={rows.length}
            pageItems={pageItems}
            onPageChange={setPageIndex}
          />
        ) : (
          <div />
        )}
        {!fixed && !section.hideAddRow ? (
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-muted-foreground hover:text-destructive"
              onClick={() => onRemoveRow(safeIndex)}
            >
              <Trash2 data-icon="inline-start" />
              Remove
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={atRowCap}
              onClick={onAddRow}
            >
              <Plus data-icon="inline-start" />
              Add
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
