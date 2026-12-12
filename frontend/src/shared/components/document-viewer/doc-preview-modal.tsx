"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, Minus, Plus, X } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { ButtonGroup } from "@/shared/components/ui/button-group";
import { Dialog, DialogContent, DialogTitle } from "@/shared/components/ui/dialog";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { PdfViewer, type PdfViewerHandle } from "@/shared/components/pdf-viewer";
import { createPdfUrl, type PdfBuffer } from "@/shared/utils/pdf-helpers";

/**
 * Large modal preview of an already-generated PDF object URL.
 * Shown via the enlarge button on document preview panes.
 */
export function DocPreviewModal({
  open,
  onOpenChange,
  fileUrl: fileUrlProp,
  buffer,
  loading = false,
  error,
  title = "Document Preview",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Object URL of the PDF to display (e.g. an existing preview URL). */
  fileUrl?: string | null;
  /** Or a raw PDF buffer; an object URL is created and revoked internally. */
  buffer?: PdfBuffer | null;
  loading?: boolean;
  error?: string | null;
  title?: string;
}) {
  const viewerRef = useRef<PdfViewerHandle>(null);
  const [scale, setScale] = useState(1);
  // One owner per object URL: created in the effect that publishes it and
  // revoked in that same effect's cleanup (no timer against a live URL).
  const [derivedUrl, setDerivedUrl] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!buffer) {
      setDerivedUrl(undefined);
      return;
    }
    const url = createPdfUrl(buffer);
    setDerivedUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [buffer]);
  const fileUrl = fileUrlProp ?? derivedUrl;

  function handlePageChange(_page: number, _total: number, nextScale: number) {
    setScale(nextScale);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex h-(--height-doc-modal) w-(--width-doc-modal) max-w-(--max-width-doc-modal) sm:max-w-(--max-width-doc-modal) flex-col overflow-hidden"
      >
        {/* no-restyle forbids p-0/gap-0 on DialogContent, so the flush shell is a
            plain wrapper that cancels the dialog's own padding. */}
        <div className="-m-4 flex flex-1 flex-col overflow-hidden">
          <div className="flex h-10 shrink-0 items-center justify-between border-b border-border bg-card px-3">
            <div className="flex items-center gap-2">
              <FileText className="size-3.5 text-primary" />
              <DialogTitle>{title}</DialogTitle>
            </div>
            {fileUrl && !loading && !error ? (
              <div className="flex items-center gap-2">
                <ButtonGroup>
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
                </ButtonGroup>
                <Button
                  type="button"
                  variant="quiet"
                  size="icon"
                  className="size-7 cursor-pointer"
                  onClick={() => onOpenChange(false)}
                  aria-label="Close preview"
                >
                  <X className="size-4" />
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="quiet"
                size="icon"
                className="size-7 cursor-pointer"
                onClick={() => onOpenChange(false)}
                aria-label="Close preview"
              >
                <X className="size-4" />
              </Button>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-hidden bg-muted/40 [&>phantom-ui]:h-full">
            <PhantomSkeleton loading={loading || (!fileUrl && !error)}>
              {error ? (
                <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
                  {error}
                </div>
              ) : fileUrl ? (
                <PdfViewer
                  ref={viewerRef}
                  fileUrl={fileUrl}
                  className="h-full"
                  onPageChange={handlePageChange}
                />
              ) : null}
            </PhantomSkeleton>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
