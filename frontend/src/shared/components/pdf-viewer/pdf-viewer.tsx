"use client";

import {
  Suspense,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Spinner } from "@/shared/components/ui/spinner";
import type { CommentAnchor, PdfComment } from "@/shared/types/approval";
import { useNavRemountKey } from "@/shared/components/nav-remount-provider";
import { PdfDocument } from "./pdf-document";

const SCALE_STEP = 0.25;
const MIN_SCALE = 0.5;
const MAX_SCALE = 3;
const FIT_MARGIN = 0.8;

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
}

type ScrollApi = {
  scrollPageIntoView: (args: { pageNumber: number }) => void;
};

export const PdfViewer = forwardRef<PdfViewerHandle, PdfViewerProps>(function PdfViewer(
  { fileUrl, className, comments = [], commentEnabled = false, onCommentSubmit, onPageChange },
  ref,
) {
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [scale, setScale] = useState(1);
  const [pageWidth, setPageWidth] = useState(0);
  const [overflowX, setOverflowX] = useState(false);
  const navRemountKey = useNavRemountKey();
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const scrollApiRef = useRef<ScrollApi | null>(null);
  const hasUserZoomed = useRef(false);

  useEffect(() => {
    if (numPages > 0) {
      onPageChange?.(currentPage, numPages, scale);
    }
  }, [currentPage, numPages, scale, onPageChange]);

  const snapScale = (x: number) =>
    Math.round(x / SCALE_STEP) * SCALE_STEP;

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
        if (viewportWidth <= 0 || pageWidth <= 0) continue;
        if (hasUserZoomed.current) continue;
        const fit = (viewportWidth * FIT_MARGIN) / pageWidth;
        const snapped = snapScale(fit);
        const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, snapped));
        setScale(clamped);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [pageWidth]);

  useEffect(() => {
    const el = scrollAreaRef.current;
    if (!el || pageWidth <= 0) return;
    const scaledWidth = pageWidth * scale;
    setOverflowX(scaledWidth > el.clientWidth);
  }, [scale, pageWidth]);

  const handlePageWidth = useCallback((w: number) => {
    setPageWidth(w);
  }, []);

  const handleScrollApi = useCallback((api: ScrollApi) => {
    scrollApiRef.current = api;
  }, []);

  const scrollToPage = (page: number) => {
    scrollApiRef.current?.scrollPageIntoView({ pageNumber: page });
  };

  useImperativeHandle(ref, () => ({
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
      setScale((s) => Math.min(MAX_SCALE, snapScale(s + SCALE_STEP)));
    },
    zoomOut: () => {
      hasUserZoomed.current = true;
      setScale((s) => Math.max(MIN_SCALE, snapScale(s - SCALE_STEP)));
    },
    getPage: () => currentPage,
    getTotalPages: () => numPages,
    getScale: () => scale,
  }), [currentPage, numPages, scale]);

  return (
    <div ref={scrollAreaRef} className={`h-full w-full overflow-hidden ${className ?? ""}`}>
      <div className="h-full w-full overflow-auto">
        <div ref={containerRef} className={`flex flex-col gap-4 p-4 ${overflowX ? "items-start" : "items-center"}`}>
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
});
