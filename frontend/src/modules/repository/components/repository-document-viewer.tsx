"use client";
import { cn } from "@/shared/lib/utils";
import { createPdfUrl, type PdfBuffer } from "@/shared/utils/pdf-helpers";
import { useEffect, useRef, useState } from "react";
import { RepositoryDocumentViewerSkeletonContent } from "./repository-document-viewer-skeleton";
import { PdfViewer, type PdfViewerHandle } from "@/shared/components/pdf-viewer";
import type { CommentAnchor, PdfComment } from "@/modules/syllabus/actions/approval.action";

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
  const [fileUrl, setFileUrl] = useState<string | undefined>(undefined);
  const [compareFileUrl, setCompareFileUrl] = useState<string | undefined>(undefined);
  const internalRef = useRef<PdfViewerHandle>(null);
  const ref = viewerRef ?? internalRef;

  useEffect(() => {
    if (!bufferData) return;
    const url = createPdfUrl(bufferData);
    setFileUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [bufferData]);

  useEffect(() => {
    if (!compareBufferData) {
      setCompareFileUrl(undefined);
      return;
    }
    const url = createPdfUrl(compareBufferData);
    setCompareFileUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [compareBufferData]);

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
