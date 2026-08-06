"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { Download, Minus, Plus, Settings2 } from "lucide-react";

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/shared/components/ui/sheet";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { ButtonGroup } from "@/shared/components/ui/button-group";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/shared/components/ui/toggle-group";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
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
  const [variant, setVariant] = useState<"compiled" | "original">("compiled");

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
        variant,
        template.updatedAt,
      ]);

      try {
        const blob = await fetchPdfBlob(cacheKey, () =>
          fetch(`/pdf/templates/${template.id}/preview?variant=${variant}`),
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
  }, [open, template?.id, template?.updatedAt, variant]);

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
        <div className="flex flex-col gap-1 px-4 pt-4 pb-2">
          <SheetHeader className="text-left">
            <SheetTitle className="text-lg leading-tight">
              {template.name}
            </SheetTitle>
          </SheetHeader>
          {template.description ? (
            <p className="text-xs text-muted-foreground line-clamp-1">
              {template.description}
            </p>
          ) : null}
        </div>

        <div className="flex items-center gap-2 border-b px-4 py-2 text-xs text-muted-foreground flex-wrap">
          <Badge variant="secondary" className="capitalize text-xs">
            {template.status}
          </Badge>
          <span className="hidden sm:inline">·</span>
          <span className="hidden sm:inline">
            Modified {format(new Date(template.updatedAt), "MMM d, yyyy")}
          </span>
          <span className="hidden sm:inline">·</span>
          <span className="hidden sm:inline">
            Created {format(new Date(template.createdAt), "MMM d, yyyy")}
          </span>
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={variant}
            onValueChange={(value) => {
              if (value) setVariant(value as "compiled" | "original");
            }}
            aria-label="Preview version"
          >
            <ToggleGroupItem value="original" className="h-7 px-2 text-xs">
              Original
            </ToggleGroupItem>
            <ToggleGroupItem value="compiled" className="h-7 px-2 text-xs">
              Compiled
            </ToggleGroupItem>
          </ToggleGroup>
          <span className="ml-auto" />
          {fileUrl && !loading && !error ? (
            <ButtonGroup className="mr-1">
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
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => {
              window.open(
                `${API_BASE_URL}/v1/templates/${template.id}/download`,
                "_blank",
              );
            }}
          >
            <Download className="size-3" />
            DOCX
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs"
            onClick={onConfigureClick}
          >
            <Settings2 className="size-3" />
            Configure
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-hidden">
          <PhantomSkeleton
            loading={loading}
            style={{ height: "100%" }}
          >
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
        </div>
      </SheetContent>
    </Sheet>
  );
}
