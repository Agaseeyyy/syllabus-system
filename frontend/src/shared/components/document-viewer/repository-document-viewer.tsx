"use client";
import { cn } from "@/shared/utils/utils";
import { createPdfUrl, type PdfBuffer } from "@/shared/utils/pdf-helpers";
import { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { RepositoryDocumentViewerSkeletonContent } from "./repository-document-viewer-skeleton";
import { PdfViewer, type PdfViewerHandle } from "@/shared/components/pdf-viewer";
import type { CommentAnchor, PdfComment } from "@/shared/types/approval";

export type { PdfViewerHandle };

export function RepositoryDocumentViewer({
  bufferData,
  compareBufferData,
  compare,
  compareLoading,
  compareError,
  isLoading,
  error,
  viewerRef,
  comments = [],
  commentEnabled = false,
  onCommentSubmit,
  onPageChange,
}: {
  bufferData?: PdfBuffer;
  compareBufferData?: PdfBuffer;
  compare?: boolean;
  compareLoading?: boolean;
  compareError?: string;
  isLoading?: boolean;
  error?: string;
  viewerRef?: React.RefObject<PdfViewerHandle | null>;
  comments?: PdfComment[];
  commentEnabled?: boolean;
  onCommentSubmit?: (anchor: CommentAnchor, message: string) => void;
  onPageChange?: (page: number, totalPages: number, scale: number) => void;
}) {
  const fileUrl = useMemo(
    () => (bufferData ? createPdfUrl(bufferData) : undefined),
    [bufferData],
  );
  const compareFileUrl = useMemo(
    () => (compareBufferData ? createPdfUrl(compareBufferData) : undefined),
    [compareBufferData],
  );

  const isCompareMode = Boolean(compare ?? compareFileUrl);

  const primaryViewerRef = useRef<PdfViewerHandle>(null);
  const compareViewerRef = useRef<PdfViewerHandle>(null);

  const [sharedScale, setSharedScale] = useState<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      // Delay revocation so pdf.js can finish fetching the URL (and React
      // StrictMode's simulated unmount in dev does not kill an in-flight
      // load). Revoking immediately races the pdf.js worker fetch and
      // produces "Unexpected server response (0)" / "Failed to load PDF".
      if (fileUrl) {
        setTimeout(() => URL.revokeObjectURL(fileUrl), 2000);
      }
      if (compareFileUrl) {
        setTimeout(() => URL.revokeObjectURL(compareFileUrl), 2000);
      }
    };
  }, [fileUrl, compareFileUrl]);

  // Expose unified imperative handle to the header controls for navigation and zooming
  useImperativeHandle(viewerRef, () => ({
    goToPrevPage: () => {
      primaryViewerRef.current?.goToPrevPage();
      if (isCompareMode) compareViewerRef.current?.goToPrevPage();
    },
    goToNextPage: () => {
      primaryViewerRef.current?.goToNextPage();
      if (isCompareMode) compareViewerRef.current?.goToNextPage();
    },
    zoomIn: () => {
      const currentScale = sharedScale ?? primaryViewerRef.current?.getScale() ?? 1;
      const nextScale = Math.min(3, Math.round((currentScale + 0.25) / 0.25) * 0.25);
      setSharedScale(nextScale);
      primaryViewerRef.current?.zoomIn();
      if (isCompareMode) compareViewerRef.current?.zoomIn();
    },
    zoomOut: () => {
      const currentScale = sharedScale ?? primaryViewerRef.current?.getScale() ?? 1;
      const nextScale = Math.max(0.5, Math.round((currentScale - 0.25) / 0.25) * 0.25);
      setSharedScale(nextScale);
      primaryViewerRef.current?.zoomOut();
      if (isCompareMode) compareViewerRef.current?.zoomOut();
    },
    getPage: () => primaryViewerRef.current?.getPage() ?? 1,
    getTotalPages: () => primaryViewerRef.current?.getTotalPages() ?? 0,
    getScale: () => sharedScale ?? primaryViewerRef.current?.getScale() ?? 1,
  }));

  return (
    <div className="flex flex-col min-h-0 h-full w-full overflow-hidden">
      <div className="flex-1 min-h-0 overflow-hidden">
        {isLoading ? (
          <RepositoryDocumentViewerSkeletonContent compare={isCompareMode} />
        ) : error ? (
          <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
            {error}
          </div>
        ) : fileUrl ? (
          <div
            className={cn(
              isCompareMode
                ? "grid h-full grid-cols-1 gap-3 p-3 lg:grid-cols-2"
                : "h-full w-full",
            )}
          >
            <PdfViewer
              ref={primaryViewerRef}
              fileUrl={fileUrl}
              comments={comments}
              commentEnabled={commentEnabled}
              onCommentSubmit={onCommentSubmit}
              onPageChange={onPageChange}
              scale={isCompareMode ? sharedScale : undefined}
              onScaleChange={isCompareMode ? setSharedScale : undefined}
            />
            {compareFileUrl ? (
              <PdfViewer
                ref={compareViewerRef}
                fileUrl={compareFileUrl}
                scale={isCompareMode ? sharedScale : undefined}
                onScaleChange={isCompareMode ? setSharedScale : undefined}
              />
            ) : isCompareMode ? (
              <div className="flex h-full items-center justify-center rounded-md border border-border bg-background p-6 text-center text-sm text-muted-foreground">
                {compareLoading ? "Loading comparison syllabus…" : compareError ?? "Comparison preview unavailable."}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
            No preview available for this document.
          </div>
        )}
      </div>
    </div>
  );
}
