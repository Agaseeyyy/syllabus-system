import { useEffect, useRef, useState, type ReactNode } from "react";

import { Badge } from "@/shared/components/ui/badge";
import { Empty, EmptyDescription } from "@/shared/components/ui/empty";
import { findLoopRowIndexForWeek } from "@/modules/syllabus/utils/loop-row-focus";
import {
  fixedLoopEntryLabel,
  getRowCompletedCount,
} from "@/modules/syllabus/utils/syllabus-section";
import { CareWeekToggle } from "./care-week-toggle/care-week-toggle";
import { FocusCardStepper } from "@/shared/components/workspace/focus-card-stepper";
import { LoopRowFields } from "./loop-row-fields";
import { PaginatedLoopGrid } from "./paginated-loop-grid";
import type { LoopRowFocusRequest } from "@/modules/syllabus/types/editor";
import type { LoopRowsProps } from "@/modules/syllabus/types/syllabus-section";
import {
  CARE_WEEK_FIELDS,
  CARE_WEEK_ROW_TYPE,
} from "@/modules/syllabus/lib/constants";

type PaginatedLoopFieldsProps = LoopRowsProps & {
  fixed: boolean;
  onAddRow: () => void;
  onRemoveRow: (rowIndex: number) => void;
  viewMode?: "stepper" | "grid";
  onViewModeChange?: (mode: "stepper" | "grid") => void;
  visibleFieldNames?: string[];
  extraControls?: ReactNode;
  focusRequest?: LoopRowFocusRequest;
  /** Called once the focus request has been scrolled into view, so the owner can consume it. */
  onFocusRequestHandled?: (nonce: number) => void;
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
  visibleFieldNames: lockedFilteredFieldNames,
  extraControls,
  choiceCatalogs,
  choiceDisabled,
  focusRequest,
  onFocusRequestHandled,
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
  const panelRef = useRef<HTMLDivElement>(null);
  const gridFocusRowRef = useRef<HTMLTableRowElement | null>(null);
  const skipScrollRef = useRef(true);
  const lastScrolledPageRef = useRef<number | null>(null);
  const handledFocusNonceRef = useRef<number | null>(null);
  const [appliedFocusNonce, setAppliedFocusNonce] = useState<number | null>(null);
  const [highlight, setHighlight] = useState<{ row: number; nonce: number } | null>(null);

  useEffect(() => {
    if (highlight === null) return;
    const timer = window.setTimeout(() => setHighlight(null), 6000);
    return () => window.clearTimeout(timer);
  }, [highlight]);

  const [prevRowCount, setPrevRowCount] = useState(rows.length);
  if (prevRowCount !== rows.length) {
    setPrevRowCount(rows.length);
    setPageIndex((current) =>
      rows.length === 0 ? 0 : Math.min(current, rows.length - 1),
    );
  }

  if (
    focusRequest &&
    focusRequest.sectionId === section.id &&
    focusRequest.nonce !== appliedFocusNonce
  ) {
    setAppliedFocusNonce(focusRequest.nonce);
    const resolvedIndex = findLoopRowIndexForWeek({
      rows,
      fields: section.fields,
      week: focusRequest.week,
      fallbackIndex: focusRequest.rowIndex,
    });
    setPageIndex(resolvedIndex);
    setHighlight({ row: resolvedIndex, nonce: focusRequest.nonce });
  }

  useEffect(() => {
    const focusNonce =
      focusRequest && focusRequest.sectionId === section.id ? focusRequest.nonce : null;
    const isFocusScroll =
      focusNonce !== null &&
      focusNonce === appliedFocusNonce &&
      handledFocusNonceRef.current !== focusNonce;

    // A focus request scrolls even when the target is row 0 (page index did not
    // change) and on first mount, where the ordinary initial page change is
    // intentionally skipped. In grid view the stepper panel is not mounted, so
    // scroll the highlighted table row itself instead.
    if (isFocusScroll) {
      skipScrollRef.current = false;
      handledFocusNonceRef.current = focusNonce;
      lastScrolledPageRef.current = pageIndex;
      const target = showAll ? gridFocusRowRef.current : panelRef.current;
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      onFocusRequestHandled?.(focusNonce);
      return;
    }

    if (skipScrollRef.current) {
      skipScrollRef.current = false;
      lastScrolledPageRef.current = pageIndex;
      return;
    }
    if (lastScrolledPageRef.current === pageIndex) return;

    lastScrolledPageRef.current = pageIndex;
    panelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [appliedFocusNonce, focusRequest, onFocusRequestHandled, pageIndex, section.id, showAll]);

  if (rows.length === 0) {
    return (
      <Empty className="min-h-32">
        <EmptyDescription>No rows in this section.</EmptyDescription>
      </Empty>
    );
  }

  const safeIndex = Math.min(pageIndex, rows.length - 1);
  const entryLabel = fixedLoopEntryLabel(section.id, safeIndex);
  const rowType = rows[safeIndex]?.row_type;
  const isCareWeek = section.supportsCareWeek && rowType === CARE_WEEK_ROW_TYPE;
  const careWeekFieldNames = isCareWeek ? CARE_WEEK_FIELDS : undefined;
  const visibleFieldNames =
    careWeekFieldNames && lockedFilteredFieldNames
      ? careWeekFieldNames.filter((name) => lockedFilteredFieldNames.includes(name))
      : careWeekFieldNames ?? lockedFilteredFieldNames;
  const visibleFields = visibleFieldNames
    ? section.fields.filter((field) => visibleFieldNames.includes(field.name))
    : section.fields;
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
        entryLabel={
          showAll
            ? `All rows · ${rows.length} row${rows.length === 1 ? "" : "s"}`
            : entryLabel
        }
        statsBadge={
          <Badge variant="outline" size="sm">
            {getRowCompletedCount(section, rows[safeIndex], visibleFieldNames, safeIndex)}/{visibleFields.length} fields
          </Badge>
        }
        extraControls={extraControls}
      />

      {showAll ? (
        <PaginatedLoopGrid
          activeRowIndex={safeIndex}
          section={section}
          control={control}
          rows={rows}
          fixed={fixed}
          onAddRow={onAddRow}
          onRemoveRow={onRemoveRow}
          atRowCap={atRowCap}
          visibleFieldNames={visibleFieldNames}
          choiceCatalogs={choiceCatalogs}
          choiceDisabled={choiceDisabled}
          focusRowRef={gridFocusRowRef}
          highlightRowIndex={highlight?.row ?? null}
        />
      ) : (
        <div
          ref={panelRef}
          data-loop-focus-highlight={highlight?.row === safeIndex ? "true" : undefined}
          className="flex flex-col gap-3.5 pt-1 rounded-lg transition-shadow"
        >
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
            choiceCatalogs={choiceCatalogs}
            choiceDisabled={choiceDisabled}
          />
        </div>
      )}
    </div>
  );
}
