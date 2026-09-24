"use client";

import { Button } from "@/shared/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  MinusIcon,
  PlusIcon,
  Settings2Icon,
} from "lucide-react";

import type { PdfViewerHandle } from "@/shared/components/pdf-viewer";

interface WorkspacePdfControlsProps {
  viewerRef?: React.RefObject<PdfViewerHandle | null>;
  pdfState: { page: number; total: number; scale: number };
}

/**
 * The PDF page/zoom popover. Self-contained: it drives the viewer through its
 * imperative handle and reads the current page/zoom state, so it needs no
 * callback back into the header. Renders nothing until a document is loaded.
 */
export function WorkspacePdfControls({
  viewerRef,
  pdfState,
}: WorkspacePdfControlsProps) {
  if (pdfState.total <= 0) return null;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="PDF controls">
          <Settings2Icon />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto p-2">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-1">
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
          </div>
          <div className="flex items-center gap-1">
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
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
