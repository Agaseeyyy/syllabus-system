"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { Download, Minus, Plus, Settings2 } from "lucide-react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/shared/components/ui/sheet";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { ButtonGroup } from "@/shared/components/ui/button-group";
import { Separator } from "@/shared/components/ui/separator";
import { Spinner } from "@/shared/components/ui/spinner";
import { PdfViewer, type PdfViewerHandle } from "@/shared/components/pdf-viewer";
import { createPdfUrl } from "@/shared/utils/pdf-helpers";
import {
  createPdfCacheKey,
  fetchPdfBlob,
} from "@/shared/utils/pdf-cache";
import { API_BASE_URL } from "@/shared/lib/api";

type TemplateDetailSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  template?: {
    id: string;
    name: string;
    description: string | null;
    status: string;
    createdAt: string;
    updatedAt: string;
    modifiedBy: string;
  };
  onConfigureClick: () => void;
};

export function TemplateDetailSheet({
  open,
  onOpenChange,
  template,
  onConfigureClick,
}: TemplateDetailSheetProps) {
  const [buffer, setBuffer] = useState<Uint8Array | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const viewerRef = useRef<PdfViewerHandle>(null);
  const [pdfState, setPdfState] = useState({ scale: 1 });

  useEffect(() => {
    if (!open || !template) return;

    let cancelled = false;
    setLoading(true);
    setError(undefined);
    setBuffer(undefined);

    (async () => {
      const cacheKey = await createPdfCacheKey([
        "template",
        template.id,
        template.updatedAt,
      ]);

      try {
        const blob = await fetchPdfBlob(cacheKey, () =>
          fetch(`/pdf/templates/${template.id}/preview`),
        );
        const pdfBuffer = new Uint8Array(await blob.arrayBuffer());
        if (!cancelled) setBuffer(pdfBuffer);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Unable to load the preview",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, template?.id, template?.updatedAt]);

  const fileUrl = useMemo(
    () => (buffer ? createPdfUrl(buffer) : undefined),
    [buffer],
  );

  useEffect(() => {
    return () => {
      if (fileUrl) {
        setTimeout(() => URL.revokeObjectURL(fileUrl), 2000);
      }
    };
  }, [fileUrl]);

  useEffect(() => {
    if (!open) return;
    const interval = setInterval(() => {
      const h = viewerRef.current;
      if (!h) return;
      setPdfState({ scale: h.getScale() });
    }, 300);
    return () => clearInterval(interval);
  }, [open]);

  if (!template) return null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full! sm:max-w-5xl! flex flex-col h-full p-0 overflow-hidden">
        <div className="p-6 pb-4">
          <SheetHeader className="text-left space-y-2">
            <div className="flex items-start justify-between gap-4">
              <SheetTitle className="text-xl">{template.name}</SheetTitle>
            </div>
            <SheetDescription>
              {template.description || "No description provided."}
            </SheetDescription>
          </SheetHeader>
        </div>

        <Separator />

        <div className="flex flex-col gap-4 p-6">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">
                Status
              </p>
              <Badge variant="secondary" className="capitalize">
                {template.status}
              </Badge>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">
                Last Modified
              </p>
              <p className="text-sm">
                {format(new Date(template.updatedAt), "MMM d, yyyy")}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">
                Created
              </p>
              <p className="text-sm">
                {format(new Date(template.createdAt), "MMM d, yyyy")}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">
                Modified By
              </p>
              <p className="text-sm">{template.modifiedBy || "Unknown"}</p>
            </div>
          </div>

          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                window.open(`${API_BASE_URL}/v1/templates/${template.id}/download`, "_blank");
              }}
              className="gap-2"
            >
              <Download className="size-3.5" />
              Download DOCX
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={onConfigureClick}
              className="gap-2"
            >
              <Settings2 className="size-3.5" />
              Configure
            </Button>
          </div>
        </div>

        <Separator />

        {fileUrl && !loading && !error ? (
          <>
            <div className="flex items-center justify-center gap-2 px-6 py-2">
              <ButtonGroup>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => viewerRef.current?.zoomOut()}
                  aria-label="Zoom out"
                >
                  <Minus className="size-4" />
                </Button>
                <span className="flex w-12 items-center justify-center text-xs font-medium tabular-nums text-foreground">
                  {Math.round(pdfState.scale * 100)}%
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => viewerRef.current?.zoomIn()}
                  aria-label="Zoom in"
                >
                  <Plus className="size-4" />
                </Button>
              </ButtonGroup>
            </div>
            <Separator />
          </>
        ) : null}

        <div className="min-h-0 flex-1 overflow-hidden">
          {loading ? (
            <div className="flex h-full items-center justify-center">
              <Spinner />
            </div>
          ) : error ? (
            <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
              {error}
            </div>
          ) : fileUrl ? (
            <PdfViewer ref={viewerRef} fileUrl={fileUrl} />
          ) : (
            <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
              No preview available for this template.
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
