import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { ChevronLeftIcon, ChevronRightIcon, Plus, Trash2 } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Empty, EmptyDescription } from "@/shared/components/ui/empty";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
} from "@/shared/components/ui/pagination";
import { Separator } from "@/shared/components/ui/separator";
import {
  buildPageIndices,
  fixedLoopEntryLabel,
  getRowCompletedCount,
  loopRowPositionLine,
} from "@/modules/syllabus/lib/helpers/syllabus-section-helpers";
import { CareWeekToggle } from "./care-week-toggle/care-week-toggle";
import { LoopRowFields } from "./loop-row-fields";
import type { LoopRowsProps } from "@/modules/syllabus/types/syllabus-section";
import { CARE_WEEK_ROW_TYPE } from "@/shared/utils/syllabus-utils";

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
  const panelRef = useRef<HTMLDivElement>(null);
  const skipScrollRef = useRef(true);

  useEffect(() => {
    setPageIndex((current) =>
      rows.length === 0 ? 0 : Math.min(current, rows.length - 1),
    );
  }, [rows.length]);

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
  const visibleFieldNames = isCareWeek ? ["duration"] : undefined;
  const visibleFieldCount = visibleFieldNames?.length ?? section.fields.length;
  const atRowCap =
    typeof section.maxLength === "number" &&
    rows.length >= section.maxLength;

  return (
    <div className="flex flex-col gap-0 overflow-hidden rounded-lg border">
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="truncate text-sm font-medium">{entryLabel}</p>
          <p className="text-xs text-muted-foreground">
            {loopRowPositionLine(section.id, safeIndex, rows.length)}
          </p>
        </div>
        <Badge variant="secondary" className="w-fit shrink-0">
          {getRowCompletedCount(section, rows[safeIndex], visibleFieldNames)}/
          {visibleFieldCount} fields
        </Badge>
      </div>

      <Separator />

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

      <Separator />

      <div className="flex flex-col items-stretch gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <LoopPagination
          sectionId={section.id}
          safeIndex={safeIndex}
          rowCount={rows.length}
          pageItems={pageItems}
          onPageChange={setPageIndex}
        />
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

type LoopPaginationProps = {
  sectionId: string;
  safeIndex: number;
  rowCount: number;
  pageItems: (number | "ellipsis")[];
  onPageChange: Dispatch<SetStateAction<number>>;
};

function LoopPagination({
  sectionId,
  safeIndex,
  rowCount,
  pageItems,
  onPageChange,
}: LoopPaginationProps) {
  return (
    <Pagination className="mx-0 w-full justify-start sm:w-auto">
      <PaginationContent className="flex-wrap gap-1">
        <PaginationItem>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={safeIndex === 0}
            onClick={() => onPageChange((p) => Math.max(0, p - 1))}
            className="gap-1"
          >
            <ChevronLeftIcon data-icon="inline-start" />
            <span className="hidden sm:inline">Previous</span>
          </Button>
        </PaginationItem>
        {pageItems.map((item, idx) =>
          item === "ellipsis" ? (
            <PaginationItem key={`ellipsis-${idx}`}>
              <PaginationEllipsis />
            </PaginationItem>
          ) : (
            <PaginationItem key={item}>
              <Button
                type="button"
                variant={item === safeIndex ? "outline" : "ghost"}
                size="icon"
                aria-label={`Go to ${fixedLoopEntryLabel(sectionId, item)}`}
                aria-current={item === safeIndex ? "page" : undefined}
                onClick={() => onPageChange(item)}
              >
                {item + 1}
              </Button>
            </PaginationItem>
          ),
        )}
        <PaginationItem>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={safeIndex >= rowCount - 1}
            onClick={() => onPageChange((p) => Math.min(rowCount - 1, p + 1))}
            className="gap-1"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRightIcon data-icon="inline-end" />
          </Button>
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
}
