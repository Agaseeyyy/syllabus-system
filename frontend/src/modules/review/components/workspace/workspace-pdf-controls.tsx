"use client";

import { Button } from "@/shared/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/shared/components/ui/popover";
import { Settings2Icon } from "lucide-react";

import {
  PdfPageControls,
  PdfZoomControls,
} from "@/shared/components/pdf-viewer/pdf-controls";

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
            <PdfPageControls viewerRef={viewerRef} pdfState={pdfState} />
          </div>
          <div className="flex items-center gap-1">
            <PdfZoomControls viewerRef={viewerRef} pdfState={pdfState} />
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
