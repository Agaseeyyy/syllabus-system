"use client";
import { cn } from "@/shared/lib/utils";
import {
  hasBufferData,
  createPdfUrl,
  getPdfScrollContainer,
  type PdfBuffer,
} from "@/modules/repository/lib/helpers/pdf-helpers";
import { useEffect, useRef, useState } from "react";
import { RepositoryDocumentViewerSkeletonContent } from "./repository-document-viewer-skeleton";
import { RepositoryDocumentViewerToolbar } from "./repository-document-viewer-toolbar";
import type { CompareCandidate } from "@/shared/components/misc/repository-compare-dialog";

export { RepositoryDocumentViewerSkeleton } from "./repository-document-viewer-skeleton";

export function RepositoryDocumentViewer({
  bufferData,
  compareBufferData,
  compareConfig,
  isLoading,
  error,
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
}) {
  const [fileUrl, setFileUrl] = useState<string | undefined>(undefined);
  const [compareFileUrl, setCompareFileUrl] = useState<string | undefined>(
    undefined,
  );
  const [loadedFrames, setLoadedFrames] = useState(0);
  const leftFrameRef = useRef<HTMLIFrameElement>(null);
  const rightFrameRef = useRef<HTMLIFrameElement>(null);
  const syncingRef = useRef(false);
  const [syncScrollEnabled, setSyncScrollEnabled] = useState(true);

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

  useEffect(() => {
    setLoadedFrames(0);
  }, [fileUrl, compareFileUrl]);

  useEffect(() => {
    if (!syncScrollEnabled || !compareFileUrl || loadedFrames < 2) return;

    const left = getPdfScrollContainer(leftFrameRef.current);
    const right = getPdfScrollContainer(rightFrameRef.current);

    if (!left || !right) return;

    function syncScroll(source: HTMLElement, target: HTMLElement) {
      if (syncingRef.current) return;
      syncingRef.current = true;
      const sourceScrollableHeight = Math.max(
        1,
        source.scrollHeight - source.clientHeight,
      );
      const targetScrollableHeight = Math.max(
        1,
        target.scrollHeight - target.clientHeight,
      );
      const scrollRatio = source.scrollTop / sourceScrollableHeight;
      target.scrollTop = scrollRatio * targetScrollableHeight;
      requestAnimationFrame(() => {
        syncingRef.current = false;
      });
    }

    const onLeftScroll = () => syncScroll(left, right);
    const onRightScroll = () => syncScroll(right, left);
    left.addEventListener("scroll", onLeftScroll);
    right.addEventListener("scroll", onRightScroll);
    return () => {
      left.removeEventListener("scroll", onLeftScroll);
      right.removeEventListener("scroll", onRightScroll);
    };
  }, [compareFileUrl, loadedFrames, syncScrollEnabled]);

  const isCompareMode = Boolean(compareFileUrl);

  return (
    <div
      className={cn(
        "flex flex-col mx-auto h-[90svh] w-full max-w-6xl rounded-md border overflow-hidden",
        isCompareMode && "max-w-11/12",
      )}
    >
      <RepositoryDocumentViewerToolbar
        isCompareMode={isCompareMode}
        syncScrollEnabled={syncScrollEnabled}
        onSyncScrollToggle={() => setSyncScrollEnabled((enabled) => !enabled)}
        compareConfig={compareConfig ? {
          currentId: compareConfig.currentId,
          currentCourseCode: compareConfig.currentCourseCode,
          candidates: compareConfig.candidates,
        } : undefined}
      />
      <div className="flex-1 bg-muted/40">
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
            <iframe
              ref={leftFrameRef}
              className="h-full w-full rounded-sm border-0"
              src={`/pdfjs/web/viewer.html?file=${encodeURIComponent(fileUrl)}`}
              title="Syllabus PDF preview"
              onLoad={() => setLoadedFrames((value) => value + 1)}
            />
            {compareFileUrl ? (
              <iframe
                ref={rightFrameRef}
                className="h-full w-full rounded-sm border-0"
                src={`/pdfjs/web/viewer.html?file=${encodeURIComponent(compareFileUrl)}`}
                title="Comparison syllabus PDF preview"
                onLoad={() => setLoadedFrames((value) => value + 1)}
              />
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}