"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, EyeOff, Minus, Plus, Maximize2 } from "lucide-react";

import { cn } from "@/shared/utils/utils";
import { Button } from "@/shared/components/ui/button";
import { ButtonGroup } from "@/shared/components/ui/button-group";
import { Spinner } from "@/shared/components/ui/spinner";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/shared/components/ui/toggle-group";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import {
  PdfViewer,
  type PdfViewerHandle,
} from "@/shared/components/pdf-viewer";
import { DocPreviewModal } from "@/shared/components/document-viewer/doc-preview-modal";
import { createPdfUrl } from "@/shared/utils/pdf-helpers";
import type { LockedFieldsState } from "@/modules/templates/types/template-classification";
import type { TemplateStructure } from "@/modules/templates/types/template-structure";

type PreviewMode = "template" | "sample";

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
  updatedAt,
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
  const [mode, setMode] = useState<PreviewMode>("sample");
  const [templateBuffer, setTemplateBuffer] = useState<Uint8Array | undefined>(
    undefined,
  );
  const [templateError, setTemplateError] = useState<string | undefined>(
    undefined,
  );
  const [templateLoading, setTemplateLoading] = useState(false);
  const [sampleBuffer, setSampleBuffer] = useState<Uint8Array | undefined>(
    undefined,
  );
  const [sampleError, setSampleError] = useState<string | undefined>(undefined);
  const [sampleLoading, setSampleLoading] = useState(false);
  const viewerRef = useRef<PdfViewerHandle>(null);
  const [pdfState, setPdfState] = useState({ scale: 1 });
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
      setTemplateLoading(true);
      setTemplateError(undefined);

      try {
        const payload = structure ? { structure } : undefined;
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
        const pdfBuffer = new Uint8Array(await blob.arrayBuffer());
        if (!cancelled) setTemplateBuffer(pdfBuffer);
      } catch (err) {
        if (!cancelled) {
          setTemplateError(
            err instanceof Error ? err.message : "Could not load preview. Try again.",
          );
        }
      } finally {
        if (!cancelled) setTemplateLoading(false);
      }
    }, 400);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [templateId, visible, structure]);

  useEffect(() => {
    if (!templateId || !visible) return;

    let cancelled = false;
    const timeout = setTimeout(async () => {
      setSampleLoading(true);
      setSampleError(undefined);
      try {
        const payload = { structure, lockedFields, defaultFields };
        const res = await fetch(
          `/pdf/templates/${templateId}/preview-sample`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          },
        );
        if (!res.ok) {
          const body = await res.json().catch(() => null);
          throw new Error(
            body?.error ?? "Could not generate sample preview. Try again.",
          );
        }
        const blob = await res.blob();
        const pdfBuffer = new Uint8Array(await blob.arrayBuffer());
        if (!cancelled) setSampleBuffer(pdfBuffer);
      } catch (err) {
        if (!cancelled) {
          setSampleError(
            err instanceof Error
              ? err.message
              : "Could not generate sample preview. Try again.",
          );
        }
      } finally {
        if (!cancelled) setSampleLoading(false);
      }
    }, 400);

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

  const buffer = mode === "template" ? templateBuffer : sampleBuffer;
  const error = mode === "template" ? templateError : sampleError;
  const loading =
    mode === "template" ? templateLoading : sampleLoading && !sampleBuffer;
  const updating = mode === "sample" && sampleLoading && Boolean(sampleBuffer);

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
        <ToggleGroup
          type="single"
          size="sm"
          variant="outline"
          value={mode}
          onValueChange={(value) => {
            if (value) setMode(value as PreviewMode);
          }}
          aria-label="Preview mode"
        >
          <ToggleGroupItem value="template" className="h-7 px-2 text-xs">
            Template
          </ToggleGroupItem>
          <ToggleGroupItem value="sample" className="h-7 px-2 text-xs">
            Filled Sample
          </ToggleGroupItem>
        </ToggleGroup>
        <span className="ml-auto flex items-center gap-2">
          {updating ? (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Spinner className="size-3" />
              Updating…
            </span>
          ) : null}
          {fileUrl && !loading && !error ? (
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
                {Math.round(pdfState.scale * 100)}%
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
                {mode === "sample"
                  ? "Generate a sample preview to see how locked values render."
                  : "No preview available for this template."}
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
        title={mode === "sample" ? "Filled Sample Preview" : "Template Preview"}
      />
    </div>
  );
}
