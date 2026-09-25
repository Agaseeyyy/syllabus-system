import type { Dispatch, SetStateAction } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
} from "@/shared/components/ui/pagination";
import { fixedLoopEntryLabel } from "@/shared/utils/section-pagination";

type LoopPaginationProps = {
  sectionId: string;
  safeIndex: number;
  rowCount: number;
  pageItems: (number | "ellipsis")[];
  onPageChange: Dispatch<SetStateAction<number>>;
};

export function LoopPagination({
  sectionId,
  safeIndex,
  rowCount,
  pageItems,
  onPageChange,
}: LoopPaginationProps) {
  return (
    <Pagination className="mx-0 w-full justify-start sm:w-auto">
      {/* Plain wrapper: PaginationContent is a ul, so the compact gap is
          inherited through Tailwind preflight's gap: inherit. */}
      <div className="flex flex-wrap gap-1">
        <PaginationContent>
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
                size="touch"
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
      </div>
    </Pagination>
  );
}
