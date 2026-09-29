"use client";

import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type { CommentAnchor, PdfComment } from "@/shared/types/approval";
import { useNavRemountKey } from "@/shared/components/nav-remount-provider";
import { PdfDocument } from "./pdf-document";

const SCALE_STEP = 0.25;
const MIN_SCALE = 0.3;
const MAX_SCALE = 3;
// Matches the horizontal p-4 padding of the inner content container so a
// fit-to-width page plus its padding exactly fills the viewport.
const FIT_GUTTER = 32;

export interface PdfViewerHandle {
  goToPrevPage: () => void;
  goToNextPage: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  getPage: () => number;
  getTotalPages: () => number;
  getScale: () => number;
}

export interface PdfViewerProps {
  fileUrl: string;
  className?: string;
  comments?: PdfComment[];
  commentEnabled?: boolean;
  onCommentSubmit?: (anchor: CommentAnchor, message: string) => void;
  onPageChange?: (page: number, totalPages: number, scale: number) => void;
  scale?: number;
  onScaleChange?: (scale: number) => void;
  scrollContainerRef?: React.Ref<HTMLDivElement>;
  onScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
  ref?: React.Ref<PdfViewerHandle>;
}

type ScrollApi = {
  scrollPageIntoView: (args: { pageNumber: number }) => void;
};

export function PdfViewer({
  fileUrl,
  className,
  comments = [],
  commentEnabled = false,
  onCommentSubmit,
  onPageChange,
  scale: controlledScale,
  onScaleChange,
  scrollContainerRef,
  onScroll,
  ref,
}: PdfViewerProps) {
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [internalScale, setInternalScale] = useState(controlledScale ?? 1);
  const scale = controlledScale !== undefined ? controlledScale : internalScale;
  const [pageWidth, setPageWidth] = useState(0);
  const navRemountKey = useNavRemountKey();
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const scrollApiRef = useRef<ScrollApi | null>(null);
  const hasUserZoomed = useRef(false);

  const snapScale = useCallback(
    (x: number) => Math.round(x / SCALE_STEP) * SCALE_STEP,
    [],
  );

  const changeScale = useCallback(
    (newScale: number) => {
      const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, newScale));
      setInternalScale(clamped);
      onScaleChange?.(clamped);
    },
    [onScaleChange],
  );

  useEffect(() => {
    if (numPages > 0) {
      onPageChange?.(currentPage, numPages, scale);
    }
  }, [currentPage, numPages, scale, onPageChange]);

  // A genuine window resize re-enables auto-fit; scrollbar-induced container
  // changes (from zooming) must NOT re-snap once the user has zoomed manually.
  useEffect(() => {
    const onResize = () => {
      hasUserZoomed.current = false;
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    const el = scrollAreaRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const viewportWidth = entry.contentRect.width;
        if (viewportWidth <= FIT_GUTTER || pageWidth <= 0) continue;
        if (hasUserZoomed.current) continue;
        // Why: syllabus PDFs are landscape (~936px at scale 1). On narrow
        // viewports the old 0.25 snap grid rounded the fit down onto the
        // MIN_SCALE floor, rendering the page at ~30% zoom. Auto-fit is
        // therefore continuous fit-to-width below 1; MIN_SCALE and
        // snapScale stay as-is for stepped manual zoom.
        const fit = (viewportWidth - FIT_GUTTER) / pageWidth;
        if (fit < 1) {
          setInternalScale(fit);
          onScaleChange?.(fit);
        } else {
          // Floor to the step grid: rounding to nearest can snap the page
          // past fit-to-width (e.g. 1.675 → 1.75), which overflows the
          // viewport into horizontal scroll on fresh open.
          const floored = Math.floor(fit / SCALE_STEP) * SCALE_STEP;
          const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, floored));
          changeScale(clamped);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [pageWidth, changeScale, onScaleChange, snapScale]);

  const handlePageWidth = useCallback((w: number) => {
    setPageWidth(w);
  }, []);

  const handleScrollApi = useCallback((api: ScrollApi) => {
    scrollApiRef.current = api;
  }, []);

  const scrollToPage = (page: number) => {
    scrollApiRef.current?.scrollPageIntoView({ pageNumber: page });
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      hasUserZoomed.current = true;
      if (e.deltaY < 0) {
        changeScale(Math.min(MAX_SCALE, snapScale(scale + SCALE_STEP)));
      } else if (e.deltaY > 0) {
        changeScale(Math.max(MIN_SCALE, snapScale(scale - SCALE_STEP)));
      }
    }
  };

  useImperativeHandle(
    ref,
    () => ({
      goToPrevPage: () => {
        const prev = Math.max(1, currentPage - 1);
        setCurrentPage(prev);
        scrollToPage(prev);
      },
      goToNextPage: () => {
        const next = Math.min(numPages, currentPage + 1);
        setCurrentPage(next);
        scrollToPage(next);
      },
      zoomIn: () => {
        hasUserZoomed.current = true;
        changeScale(Math.min(MAX_SCALE, snapScale(scale + SCALE_STEP)));
      },
      zoomOut: () => {
        hasUserZoomed.current = true;
        changeScale(Math.max(MIN_SCALE, snapScale(scale - SCALE_STEP)));
      },
      getPage: () => currentPage,
      getTotalPages: () => numPages,
      getScale: () => scale,
    }),
    [currentPage, numPages, scale, changeScale, snapScale],
  );

  return (
    <div
      ref={scrollAreaRef}
      onWheel={handleWheel}
      className={`h-full w-full overflow-hidden ${className ?? ""}`}
    >
      <div
        ref={scrollContainerRef}
        onScroll={onScroll}
        className="h-full w-full overflow-auto"
      >
        <div
          ref={containerRef}
          className="w-fit min-w-full flex flex-col items-center gap-4 p-4"
        >
          <PdfDocument
            key={`${fileUrl}:${navRemountKey}`}
            fileUrl={fileUrl}
            comments={comments}
            commentEnabled={commentEnabled}
            onCommentSubmit={onCommentSubmit}
            onLoadSuccess={setNumPages}
            onPageWidthChange={handlePageWidth}
            onScrollApi={handleScrollApi}
            scale={scale}
          />
        </div>
      </div>
    </div>
  );
}
