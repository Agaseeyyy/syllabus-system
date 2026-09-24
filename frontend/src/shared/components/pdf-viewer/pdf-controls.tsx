"use client";

import { Button } from "@/shared/components/ui/button";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  MinusIcon,
  PlusIcon,
} from "lucide-react";

import type { PdfViewerHandle } from "./pdf-viewer";

type PdfControlsProps = {
  viewerRef?: React.RefObject<PdfViewerHandle | null>;
  pdfState: { page: number; total: number; scale: number };
};

/**
 * The prev/next page buttons with the page counter, driven through the
 * viewer's imperative handle. Renders the bare row children so each caller
 * keeps its own container (inline button group or popover row).
 */
export function PdfPageControls({ viewerRef, pdfState }: PdfControlsProps) {
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => viewerRef?.current?.goToPrevPage()}
        disabled={pdfState.page <= 1}
        aria-label="Previous page"
      >
        <ChevronLeftIcon />
      </Button>
      <span className="flex w-12 items-center justify-center text-xs font-medium tabular-nums text-foreground">
        {pdfState.page}/{pdfState.total}
      </span>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => viewerRef?.current?.goToNextPage()}
        disabled={pdfState.page >= pdfState.total}
        aria-label="Next page"
      >
        <ChevronRightIcon />
      </Button>
    </>
  );
}

/** The zoom out/in buttons with the scale readout. Bare row children. */
export function PdfZoomControls({ viewerRef, pdfState }: PdfControlsProps) {
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => viewerRef?.current?.zoomOut()}
        aria-label="Zoom out"
      >
        <MinusIcon />
      </Button>
      <span className="flex w-12 items-center justify-center text-xs font-medium tabular-nums text-foreground">
        {Math.round(pdfState.scale * 100)}%
      </span>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => viewerRef?.current?.zoomIn()}
        aria-label="Zoom in"
      >
        <PlusIcon />
      </Button>
    </>
  );
}
