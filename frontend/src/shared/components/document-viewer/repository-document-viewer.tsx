"use client";
import { cn } from "@/shared/utils/utils";
import { createPdfUrl, type PdfBuffer } from "@/shared/utils/pdf-helpers";
import { useEffect, useMemo, useRef } from "react";
import { RepositoryDocumentViewerSkeletonContent } from "./repository-document-viewer-skeleton";
import { PdfViewer, type PdfViewerHandle } from "@/shared/components/pdf-viewer";
import type { CommentAnchor, PdfComment } from "@/shared/types/approval";

export { RepositoryDocumentViewerSkeleton } from "./repository-document-viewer-skeleton";
export type { PdfViewerHandle };

export function RepositoryDocumentViewer({
  bufferData,
  compareBufferData,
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
  const internalRef = useRef<PdfViewerHandle>(null);
  const ref = viewerRef ?? internalRef;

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

  const isCompareMode = Boolean(compareFileUrl);

  return (
    <div
      className={cn(
        "flex flex-col min-h-0 w-full overflow-hidden",
        isCompareMode ? "max-w-11/12" : "h-full",
      )}
    >
      <div className="flex-1 min-h-0 overflow-hidden">
        {isLoading ? (
          <RepositoryDocumentViewerSkeletonContent />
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
              ref={ref}
              fileUrl={fileUrl}
              comments={comments}
              commentEnabled={commentEnabled}
              onCommentSubmit={onCommentSubmit}
              onPageChange={onPageChange}
            />
            {compareFileUrl ? (
              <PdfViewer fileUrl={compareFileUrl} />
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
