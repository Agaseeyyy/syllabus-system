"use client";

import { useEffect, useMemo, useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { PdfViewer } from "@/shared/components/pdf-viewer";
import { createPdfUrl } from "@/shared/utils/pdf-helpers";
import {
  createPdfCacheKey,
  fetchPdfBlob,
} from "@/shared/utils/pdf-cache";

type TemplatePreviewDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  template: {
    id: string;
    name: string;
    updatedAt: string;
  };
};

export function TemplatePreviewDialog({
  open,
  onOpenChange,
  template,
}: TemplatePreviewDialogProps) {
  const [buffer, setBuffer] = useState<Uint8Array | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setLoading(true);
    setError(undefined);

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
  }, [open, template.id, template.updatedAt]);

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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[85vh] w-[min(1100px,95vw)] max-w-none flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b px-6 py-4 text-left">
          <DialogTitle>{template.name}</DialogTitle>
          <DialogDescription>Template preview</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-hidden">
          <PhantomSkeleton loading={loading}>
            {error ? (
              <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
                {error}
              </div>
            ) : fileUrl ? (
              <PdfViewer fileUrl={fileUrl} />
            ) : (
              <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
                No preview available for this template.
              </div>
            )}
          </PhantomSkeleton>
        </div>
      </DialogContent>
    </Dialog>
  );
}
