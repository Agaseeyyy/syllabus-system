"use client";

import { Button } from "@/shared/components/ui/button";
import { CurriculumCard } from "./curriculum-card";
import type { CurriculumOption } from "@/modules/courses/types/curriculum";

type Props = {
  rows: CurriculumOption[];
  startRow: number;
  endRow: number;
  totalRows: number;
  pageIndex: number;
  pageCount: number;
  onPageChange: (delta: number) => void;
  onEdit: (curriculum: CurriculumOption) => void;
};

// Grid presentation of a page of curricula with its own prev/next footer.
export function CurriculumGridView({
  rows,
  startRow,
  endRow,
  totalRows,
  pageIndex,
  pageCount,
  onPageChange,
  onEdit,
}: Props) {
  return (
    <div className="flex flex-col gap-4 px-4 lg:px-6 py-4">
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((curriculum) => (
          <CurriculumCard
            key={curriculum.id}
            curriculum={curriculum}
            onView={onEdit}
          />
        ))}
      </div>

      <div className="flex items-center justify-between px-1 mt-2">
        <p className="text-sm text-muted-foreground">
          Showing{" "}
          <span className="font-medium text-foreground">{startRow}</span>
          –<span className="font-medium text-foreground">{endRow}</span> of{" "}
          <span className="font-medium text-foreground">{totalRows}</span>{" "}
          curricula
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
