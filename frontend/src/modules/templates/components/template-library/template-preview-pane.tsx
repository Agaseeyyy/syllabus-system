"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, EyeOff, Minus, Plus } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { ButtonGroup } from "@/shared/components/ui/button-group";
import { Spinner } from "@/shared/components/ui/spinner";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import {
  PdfViewer,
  type PdfViewerHandle,
} from "@/shared/components/pdf-viewer";
import { createPdfUrl } from "@/shared/utils/pdf-helpers";
import { createPdfCacheKey, fetchPdfBlob } from "@/shared/utils/pdf-cache";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";

type TemplatePreviewPaneProps = {
  templateId: string;
  structure: TemplateStructure;
  lockedFields: LockedFieldsState;
  defaultFields: LockedFieldsState;
};

export function TemplatePreviewPane({
  templateId,
  structure,
  lockedFields,
  defaultFields,
}: TemplatePreviewPaneProps) {
  const [visible, setVisible] = useState(false);
  const [sampleBuffer, setSampleBuffer] = useState<Uint8Array | undefined>(
    undefined,
  );
  const [sampleError, setSampleError] = useState<string | undefined>(undefined);
  const [sampleLoading, setSampleLoading] = useState(false);
  const viewerRef = useRef<PdfViewerHandle>(null);
  const [pdfState, setPdfState] = useState({ scale: 1 });

  useEffect(() => {
    if (!templateId || !visible) return;

    let cancelled = false;
    const timeout = setTimeout(async () => {
      setSampleLoading(true);
      setSampleError(undefined);
      try {
        const payload = { structure, lockedFields, defaultFields };
        const cacheKey = await createPdfCacheKey(
          ["template", templateId, "sample"],
          payload,
        );
        const blob = await fetchPdfBlob(cacheKey, () =>
          fetch(`/pdf/templates/${templateId}/preview-sample`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          }),
        );
        const pdfBuffer = new Uint8Array(await blob.arrayBuffer());
        if (!cancelled) setSampleBuffer(pdfBuffer);
      } catch (err) {
        if (!cancelled) {
          setSampleError(
            err instanceof Error
              ? err.message
              : "Unable to generate the sample preview",
          );
        }
      } finally {
        if (!cancelled) setSampleLoading(false);
      }
    }, 600);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [templateId, visible, structure, lockedFields, defaultFields]);

  useEffect(() => {
    const interval = setInterval(() => {
      const h = viewerRef.current;
      if (!h) return;
      setPdfState({ scale: h.getScale() });
    }, 300);
    return () => clearInterval(interval);
  }, []);

  const updating = sampleLoading && Boolean(sampleBuffer);

  const fileUrl = useMemo(
    () => (sampleBuffer ? createPdfUrl(sampleBuffer) : undefined),
    [sampleBuffer],
  );

  useEffect(() => {
    return () => {
      if (fileUrl) {
        setTimeout(() => URL.revokeObjectURL(fileUrl), 2000);
      }
    };
  }, [fileUrl]);

  if (!visible) {
    return (
      <Button
        type="button"
        variant="outline"
        onClick={() => setVisible(true)}
        className="w-full shrink-0"
      >
        <Eye className="size-4" /> Show Preview
      </Button>
    );
  }

  return (
    <div className="flex h-[55svh] min-h-0 shrink-0 flex-col overflow-hidden rounded-xl border bg-card/30">
      <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setVisible(false)}
          className="h-7 px-2 text-xs"
        >
          <EyeOff className="size-3.5" /> Hide
        </Button>
        <span className="ml-auto flex items-center gap-2">
          {updating ? (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Spinner className="size-3" />
              Updating...
            </span>
          ) : null}
          {fileUrl && !sampleLoading && !sampleError ? (
            <ButtonGroup>
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                onClick={() => viewerRef.current?.zoomOut()}
                aria-label="Zoom out"
              >
                <Minus className="size-3.5" />
              </Button>
              <span className="flex w-10 items-center justify-center text-xs font-medium tabular-nums text-foreground">
                {Math.round(pdfState.scale * 100)}%
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                onClick={() => viewerRef.current?.zoomIn()}
                aria-label="Zoom in"
              >
                <Plus className="size-3.5" />
              </Button>
            </ButtonGroup>
          ) : null}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">
        {!templateId ? (
          <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
            Save the template to preview it.
          </div>
        ) : (
          <PhantomSkeleton loading={sampleLoading && !sampleBuffer}>
            {sampleError ? (
              <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
                {sampleError}
              </div>
            ) : fileUrl ? (
              <PdfViewer ref={viewerRef} fileUrl={fileUrl} />
            ) : (
              <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
                Generate a sample preview to see how locked values render.
              </div>
            )}
          </PhantomSkeleton>
        )}
      </div>
    </div>
  );
}
