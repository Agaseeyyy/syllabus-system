"use client";

import { Minus, Plus } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import type { PdfViewerHandle } from "@/shared/components/pdf-viewer";

type TemplatePdfZoomControlsProps = {
  viewerRef: React.RefObject<PdfViewerHandle | null>;
  scale: number;
};

/**
 * Compact zoom out / scale readout / zoom in row driven through the viewer's
 * imperative handle. Renders bare row children so each caller keeps its own
 * ButtonGroup container.
 */
export function TemplatePdfZoomControls({
  viewerRef,
  scale,
}: TemplatePdfZoomControlsProps) {
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-7"
        onClick={() => viewerRef.current?.zoomOut()}
        aria-label="Zoom out"
      >
        <Minus className="size-3.5" />
      </Button>
      <span className="flex w-10 items-center justify-center text-xs font-medium tabular-nums text-foreground">
        {Math.round(scale * 100)}%
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-7"
        onClick={() => viewerRef.current?.zoomIn()}
        aria-label="Zoom in"
      >
        <Plus className="size-3.5" />
      </Button>
    </>
  );
}
