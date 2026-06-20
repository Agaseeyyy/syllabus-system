"use client";
import {
  RepositoryCompareDialog,
  type CompareCandidate,
} from "@/components/repository-compare-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDownUpIcon,
  SquareCenterlineDashedHorizontal,
} from "lucide-react";

type PdfBuffer =
  | {
      data: ArrayLike<number>;
    }
  | ArrayLike<number>;

function hasBufferData(value: PdfBuffer): value is { data: ArrayLike<number> } {
  return typeof value === "object" && value !== null && "data" in value;
}

function createPdfUrl(bufferData: PdfBuffer) {
  const dataArray = hasBufferData(bufferData) ? bufferData.data : bufferData;
  const uint8Array = new Uint8Array(dataArray);
  const blob = new Blob([uint8Array], { type: "application/pdf" });

  return URL.createObjectURL(blob);
}

function getPdfScrollContainer(frame: HTMLIFrameElement | null) {
  return frame?.contentDocument?.getElementById("viewerContainer");
}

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
      <div className="flex shrink-0 items-center justify-end gap-2 border-b bg-background px-3 py-2 z-10">
        {isCompareMode ? (
          <Button
            type="button"
            variant={syncScrollEnabled ? "secondary" : "outline"}
            size="sm"
            onClick={() => setSyncScrollEnabled((enabled) => !enabled)}
          >
            <ArrowDownUpIcon className="size-4" />
            {syncScrollEnabled ? "Sync Scroll On" : "Sync Scroll Off"}
          </Button>
        ) : null}
        {compareConfig ? (
          <RepositoryCompareDialog
            currentId={compareConfig.currentId}
            currentCourseCode={compareConfig.currentCourseCode}
            candidates={compareConfig.candidates}
            trigger={
              <Button variant="outline" size="sm">
                <SquareCenterlineDashedHorizontal size="sm" />
                Compare
              </Button>
            }
          />
        ) : null}
      </div>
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

export function RepositoryDocumentViewerSkeleton({
  compare = false,
}: {
  compare?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col mx-auto h-[90svh] w-full max-w-6xl rounded-md border overflow-hidden",
        compare && "max-w-11/12",
      )}
    >
      <div className="flex shrink-0 items-center justify-end gap-2 border-b bg-background px-3 py-2">
        {compare ? <Skeleton className="h-8 w-28" /> : null}
        <Skeleton className="h-8 w-20" />
      </div>
      <RepositoryDocumentViewerSkeletonContent compare={compare} />
    </div>
  );
}

function RepositoryDocumentViewerSkeletonContent({
  compare = false,
}: {
  compare?: boolean;
}) {
  return (
    <div className="h-full bg-muted/40">
      <div
        className={cn(
          compare
            ? "grid h-full grid-cols-1 gap-3 p-3 lg:grid-cols-2"
            : "h-full",
        )}
      >
        <PdfPaneSkeleton compact={compare} />
        {compare ? <PdfPaneSkeleton compact /> : null}
      </div>
    </div>
  );
}

function PdfPaneSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-sm bg-card">
      <div className="flex h-8 shrink-0 items-center justify-between border-b bg-sidebar px-3">
        <div className="flex items-center gap-2">
          <Skeleton className="size-4" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-4 w-12" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="size-4" />
          <Skeleton className="size-4" />
          <Skeleton className="size-4" />
        </div>
      </div>

      <div className="flex flex-1 justify-center overflow-hidden bg-muted/60 p-4">
        <div
          className={cn(
            "flex w-full flex-col gap-3",
            compact ? "max-w-2xl" : "max-w-6xl",
          )}
        >
          <Skeleton
            className={cn(
              "mx-auto w-full rounded-sm bg-background",
              compact ? "h-[70svh] max-w-2xl" : "h-full w-full",
            )}
          />

          {compact && (
            <Skeleton
              className={cn(
                "mx-auto w-full rounded-sm bg-background",
                compact ? "h-[55svh] max-w-2xl" : "h-[64svh] max-w-4xl",
              )}
            />
          )}
        </div>
      </div>
    </div>
  );
}
