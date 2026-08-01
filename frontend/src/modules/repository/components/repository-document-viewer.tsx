"use client";
import { cn } from "@/shared/lib/utils";
import {
  hasBufferData,
  createPdfUrl,
  type PdfBuffer,
} from "@/modules/repository/utils/pdf-helpers";
import { useEffect, useRef, useState } from "react";
import { RepositoryDocumentViewerSkeletonContent } from "./repository-document-viewer-skeleton";
import { RepositoryDocumentViewerToolbar } from "./repository-document-viewer-toolbar";
import { PdfViewer, type PdfViewerHandle } from "@/shared/components/pdf-viewer";
import type { CompareCandidate } from "@/shared/components/misc/repository-compare-dialog";
import type { ActivityLog, CommentAnchor } from "@/modules/syllabus/actions/approval.action";

export { RepositoryDocumentViewerSkeleton } from "./repository-document-viewer-skeleton";
export type { PdfViewerHandle };

export function RepositoryDocumentViewer({
  bufferData,
  compareBufferData,
  compareConfig,
  isLoading,
  error,
  viewerRef,
  comments = [],
  commentEnabled = false,
  onCommentSubmit,
}: {
  bufferData?: PdfBuffer;
  compareBufferData?: PdfBuffer;
  compareConfig?: {
    currentId: string;
    currentCourseCode?: string;
    candidates: CompareCandidate[];
  };
  isLoading?: boolean;
  error?: string;
  viewerRef?: React.RefObject<PdfViewerHandle | null>;
  comments?: ActivityLog[];
  commentEnabled?: boolean;
  onCommentSubmit?: (anchor: CommentAnchor, message: string) => void;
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
      {(isCompareMode || compareConfig) && (
        <RepositoryDocumentViewerToolbar
          isCompareMode={isCompareMode}
          syncScrollEnabled={false}
          onSyncScrollToggle={() => {}}
          compareConfig={compareConfig ? {
            currentId: compareConfig.currentId,
            currentCourseCode: compareConfig.currentCourseCode,
            candidates: compareConfig.candidates,
          } : undefined}
        />
      )}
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
                : "h-full",
            )}
          >
            <PdfViewer
              ref={ref}
              fileUrl={fileUrl}
              comments={comments}
              commentEnabled={commentEnabled}
              onCommentSubmit={onCommentSubmit}
            />
            {compareFileUrl ? (
              <PdfViewer fileUrl={compareFileUrl} />
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}