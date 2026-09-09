"use client";

import React, { useEffect, useState } from "react";
import { EyeOff, RefreshCw, AlertCircle, FileText, Maximize2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Spinner } from "@/shared/components/ui/spinner";
import { PdfViewer } from "@/shared/components/pdf-viewer";
import { DocPreviewModal } from "@/shared/components/document-viewer/doc-preview-modal";
import { cn } from "@/shared/utils/utils";

export interface DraftPreviewPaneProps {
  previewUrl: string | null;
  isPreviewing: boolean;
  error?: string | null;
  onRefresh: () => void;
  onClose: () => void;
  className?: string;
}

export function DraftPreviewPane({
  previewUrl,
  isPreviewing,
  error,
  onRefresh,
  onClose,
  className,
}: DraftPreviewPaneProps) {
  const [enlarged, setEnlarged] = useState(false);
  // Auto-generate preview if opened and no previewUrl exists yet
  useEffect(() => {
    if (!previewUrl && !isPreviewing && !error) {
      onRefresh();
    }
  }, [previewUrl, isPreviewing, error, onRefresh]);

  return (
    <aside
      className={cn(
        "flex min-h-0 flex-1 flex-col border-l border-border bg-card/30 overflow-hidden select-none",
        className
      )}
    >
      {/* Pane Top Header */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-border bg-card px-3">
        <div className="flex items-center gap-2">
          <FileText className="size-3.5 text-primary" />
          <span className="text-xs font-semibold text-foreground">
            Document Preview
          </span>
        </div>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onRefresh}
            disabled={isPreviewing}
            className="size-7 cursor-pointer text-muted-foreground hover:text-foreground"
            title="Refresh preview"
          >
            <RefreshCw className={cn("size-3.5", isPreviewing && "animate-spin")} />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setEnlarged(true)}
            disabled={!previewUrl || isPreviewing}
            className="size-7 cursor-pointer text-muted-foreground hover:text-foreground"
            title="Enlarge preview"
          >
            <Maximize2 className="size-3.5" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="size-7 cursor-pointer text-muted-foreground hover:text-foreground"
            title="Close preview"
          >
            <EyeOff className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* Pane Body */}
      <div className="relative flex-1 min-h-0 bg-muted/20">
        {isPreviewing ? (
          <div className="flex h-full flex-col items-center justify-center gap-2.5 p-6 text-center">
            <Spinner className="size-6 text-primary" />
            <p className="text-xs font-medium text-muted-foreground">
              Generating document preview…
            </p>
          </div>
        ) : error ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <div className="flex size-10 items-center justify-center rounded-full bg-rose-500/10 text-rose-600">
              <AlertCircle className="size-5" />
            </div>
            <div className="max-w-xs space-y-1">
              <p className="text-xs font-semibold text-foreground">Preview failed</p>
              <p className="text-xs text-muted-foreground">{error}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRefresh}
              className="h-7 text-xs cursor-pointer"
            >
              Retry
            </Button>
          </div>
        ) : previewUrl ? (
          <PdfViewer fileUrl={previewUrl} className="h-full" />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <FileText className="size-8 text-muted-foreground/40" />
            <p className="text-xs text-muted-foreground max-w-xs">
              Generate a PDF preview to see the syllabus layout before export.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRefresh}
              className="h-8 text-xs cursor-pointer"
            >
              Generate Preview
            </Button>
          </div>
        )}
      </div>

      <DocPreviewModal
        open={enlarged}
        onOpenChange={setEnlarged}
        fileUrl={previewUrl}
        loading={isPreviewing}
        error={error}
      />
    </aside>
  );
}
