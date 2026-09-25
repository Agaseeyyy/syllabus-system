"use client";

import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, Maximize2 } from "lucide-react";

import { cn } from "@/shared/utils/utils";
import { Button } from "@/shared/components/ui/button";
import { ButtonGroup } from "@/shared/components/ui/button-group";
import { Spinner } from "@/shared/components/ui/spinner";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import {
  PdfViewer,
  type PdfViewerHandle,
} from "@/shared/components/pdf-viewer";
import { DocPreviewModal } from "@/shared/components/document-viewer/doc-preview-modal";
import { usePdfPreviewFrame } from "@/modules/templates/hooks/use-pdf-preview-frame";
import { TemplatePdfZoomControls } from "@/modules/templates/components/template-library/template-pdf-zoom-controls";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";

type TemplatePreviewPaneProps = {
  templateId: string;
  updatedAt?: string;
  structure: TemplateStructure;
  lockedFields: LockedFieldsState;
  defaultFields: LockedFieldsState;
  className?: string;
  visible?: boolean;
  defaultVisible?: boolean;
  onVisibleChange?: (visible: boolean) => void;
};

export function TemplatePreviewPane({
  templateId,
  structure,
  lockedFields,
  defaultFields,
  className,
  visible: propVisible,
  defaultVisible,
  onVisibleChange,
}: TemplatePreviewPaneProps) {
  const [internalVisible, setInternalVisible] = useState(defaultVisible ?? false);
  const isControlled = propVisible !== undefined;
  const visible = isControlled ? propVisible : internalVisible;
  const [pdfBuffer, setPdfBuffer] = useState<Uint8Array | undefined>(
    undefined,
  );
  const [pdfError, setPdfError] = useState<string | undefined>(
    undefined,
  );
  const [pdfLoading, setPdfLoading] = useState(false);
  const viewerRef = useRef<PdfViewerHandle>(null);
  const [enlarged, setEnlarged] = useState(false);

  const handleSetVisible = (next: boolean) => {
    if (!isControlled) {
      setInternalVisible(next);
    }
    onVisibleChange?.(next);
  };

  useEffect(() => {
    if (!templateId || !visible) return;

    let cancelled = false;
    const timeout = setTimeout(async () => {
      setPdfLoading(true);
      setPdfError(undefined);

      try {
        const payload = structure
          ? { structure, lockedFields, defaultFields }
          : undefined;
        const res = await fetch(
          `/pdf/templates/${templateId}/preview?variant=template`,
          {
            method: payload ? "POST" : "GET",
            headers: payload
              ? { "Content-Type": "application/json" }
              : undefined,
            body: payload ? JSON.stringify(payload) : undefined,
          },
        );
        if (!res.ok) {
          const body = await res.json().catch(() => null);
          throw new Error(body?.error ?? "Could not load preview. Try again.");
        }
        const blob = await res.blob();
        const pdfBytes = new Uint8Array(await blob.arrayBuffer());
        if (!cancelled) setPdfBuffer(pdfBytes);
      } catch (err) {
        if (!cancelled) {
          setPdfError(
            err instanceof Error ? err.message : "Could not load preview. Try again.",
          );
        }
      } finally {
        if (!cancelled) setPdfLoading(false);
      }
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [templateId, visible, structure, lockedFields, defaultFields]);

  const buffer = pdfBuffer;
  const error = pdfError;
  const loading = pdfLoading && !pdfBuffer;
  const updating = pdfLoading && Boolean(pdfBuffer);

  const { fileUrl, scale } = usePdfPreviewFrame({ buffer, viewerRef });

  if (!visible) {
    return (
      <Button
        type="button"
        variant="outline"
        onClick={() => handleSetVisible(true)}
        className="w-full shrink-0"
      >
        <Eye className="size-4" /> Show Preview
      </Button>
    );
  }

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border bg-card/30 min-h-0",
        className,
      )}
    >
      <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => handleSetVisible(false)}
          className="h-7 px-2 text-xs"
        >
          <EyeOff className="size-3.5" /> Hide
        </Button>
        <span className="text-xs font-medium text-muted-foreground">
          Template Preview
        </span>
        <span className="ml-auto flex items-center gap-2">
          {updating ? (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Spinner className="size-3" />
              Updating…
            </span>
          ) : null}
          {fileUrl && !loading && !error ? (
            <ButtonGroup>
              <TemplatePdfZoomControls viewerRef={viewerRef} scale={scale} />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                onClick={() => setEnlarged(true)}
                aria-label="Enlarge preview"
                title="Enlarge preview"
              >
                <Maximize2 className="size-3.5" />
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
          <PhantomSkeleton loading={loading} style={{ height: "100%" }}>
            {error ? (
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
          </PhantomSkeleton>
        )}
      </div>

      <DocPreviewModal
        open={enlarged}
        onOpenChange={setEnlarged}
        fileUrl={fileUrl}
        loading={loading}
        error={error}
        title="Template Preview"
      />
    </div>
  );
}
