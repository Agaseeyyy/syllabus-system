"use client";
import { cn } from "@/shared/utils/utils";
import { createPdfUrl, type PdfBuffer } from "@/shared/utils/pdf-helpers";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RepositoryDocumentViewerSkeletonContent } from "./repository-document-viewer-skeleton";
import { PdfViewer, type PdfViewerHandle } from "@/shared/components/pdf-viewer";
import type { CommentAnchor, PdfComment } from "@/shared/types/approval";

export { RepositoryDocumentViewerSkeleton } from "./repository-document-viewer-skeleton";
export type { PdfViewerHandle };

export function RepositoryDocumentViewer({
  bufferData,
  compareBufferData,
  compare,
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
  const primaryScrollRef = useRef<HTMLDivElement | null>(null);
  const compareScrollRef = useRef<HTMLDivElement | null>(null);
  const isSyncingScroll = useRef(false);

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

  // Synchronize scroll position between primary and compare viewports
  const handlePrimaryScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    if (!compareScrollRef.current || isSyncingScroll.current) return;
    const source = e.currentTarget;
    const target = compareScrollRef.current;
    const maxSourceY = source.scrollHeight - source.clientHeight;
    const maxTargetY = target.scrollHeight - target.clientHeight;

    isSyncingScroll.current = true;
    if (maxSourceY > 0 && maxTargetY > 0) {
      const ratioY = source.scrollTop / maxSourceY;
      target.scrollTop = ratioY * maxTargetY;
    }

    const maxSourceX = source.scrollWidth - source.clientWidth;
    const maxTargetX = target.scrollWidth - target.clientWidth;
    if (maxSourceX > 0 && maxTargetX > 0) {
      const ratioX = source.scrollLeft / maxSourceX;
      target.scrollLeft = ratioX * maxTargetX;
    }

    requestAnimationFrame(() => {
      isSyncingScroll.current = false;
    });
  }, []);

  const handleCompareScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    if (!primaryScrollRef.current || isSyncingScroll.current) return;
    const source = e.currentTarget;
    const target = primaryScrollRef.current;
    const maxSourceY = source.scrollHeight - source.clientHeight;
    const maxTargetY = target.scrollHeight - target.clientHeight;

    isSyncingScroll.current = true;
    if (maxSourceY > 0 && maxTargetY > 0) {
      const ratioY = source.scrollTop / maxSourceY;
      target.scrollTop = ratioY * maxTargetY;
    }

    const maxSourceX = source.scrollWidth - source.clientWidth;
    const maxTargetX = target.scrollWidth - target.clientWidth;
    if (maxSourceX > 0 && maxTargetX > 0) {
      const ratioX = source.scrollLeft / maxSourceX;
      target.scrollLeft = ratioX * maxTargetX;
    }

    requestAnimationFrame(() => {
      isSyncingScroll.current = false;
    });
  }, []);

  // Expose unified imperative handle to the header controls for navigation and zooming
  useEffect(() => {
    if (!viewerRef) return;
    (viewerRef as React.MutableRefObject<PdfViewerHandle | null>).current = {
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
    };
  });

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
              scrollContainerRef={primaryScrollRef}
              onScroll={isCompareMode ? handlePrimaryScroll : undefined}
            />
            {compareFileUrl ? (
              <PdfViewer
                ref={compareViewerRef}
                fileUrl={compareFileUrl}
                scale={isCompareMode ? sharedScale : undefined}
                onScaleChange={isCompareMode ? setSharedScale : undefined}
                scrollContainerRef={compareScrollRef}
                onScroll={isCompareMode ? handleCompareScroll : undefined}
              />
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
