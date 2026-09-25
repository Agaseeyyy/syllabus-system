"use client";

import type * as React from "react";

import { Button } from "@/shared/components/ui/button";

type PaginatedCardGridProps = {
  children: React.ReactNode;
  startRow: number;
  endRow: number;
  totalRows: number;
  /** Plural noun shown in the footer summary, e.g. "courses". */
  itemLabel: string;
  pageIndex: number;
  pageCount: number;
  onPageChange: (delta: number) => void;
};

/** Grid presentation of one page of cards with a prev/next footer. */
export function PaginatedCardGrid({
  children,
  startRow,
  endRow,
  totalRows,
  itemLabel,
  pageIndex,
  pageCount,
  onPageChange,
}: PaginatedCardGridProps) {
  return (
    <div className="flex flex-col gap-4 px-4 lg:px-6 py-4">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {children}
      </div>

      <div className="flex items-center justify-between px-1 mt-2">
        <p className="text-sm text-muted-foreground">
          Showing{" "}
          <span className="font-medium text-foreground">{startRow}</span>–
          <span className="font-medium text-foreground">{endRow}</span> of{" "}
          <span className="font-medium text-foreground">{totalRows}</span>{" "}
          {itemLabel}
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onPageChange(-1)}
            disabled={pageIndex === 0}
          >
            Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onPageChange(1)}
            disabled={pageIndex >= pageCount - 1}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}
