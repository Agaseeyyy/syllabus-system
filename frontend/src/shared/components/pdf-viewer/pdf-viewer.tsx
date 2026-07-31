"use client";

import { Suspense, forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Spinner } from "@/shared/components/ui/spinner";
import { ScrollArea } from "@/shared/components/ui/scroll-area";

const PdfDocument = dynamic(
  () => import("./pdf-document").then((mod) => mod.PdfDocument),
  { ssr: false, loading: () => <Spinner data-icon="inline-start" /> },
);

const SCALE_STEP = 0.25;
const MIN_SCALE = 0.5;
const MAX_SCALE = 3;

export interface PdfViewerHandle {
  goToPrevPage: () => void;
  goToNextPage: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  rotate: () => void;
  getPage: () => number;
  getTotalPages: () => number;
  getScale: () => number;
}

interface PdfViewerProps {
  fileUrl: string;
  className?: string;
}

export const PdfViewer = forwardRef<PdfViewerHandle, PdfViewerProps>(function PdfViewer({ fileUrl, className }, ref) {
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const viewportRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  // Find the ScrollArea viewport element
  const rootRef = useCallback((node: HTMLDivElement | null) => {
    if (node) {
      viewportRef.current = node.querySelector("[data-slot='scroll-area-viewport']");
    }
  }, []);

  const onDocumentLoad = useCallback((n: number) => {
    setNumPages(n);
  }, []);

  // Track current page from scroll position
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || numPages === 0) return;

    function onScroll() {
      const containerRect = viewport!.getBoundingClientRect();
      const midY = containerRect.top + containerRect.height / 3;
      let closest = 1;
      let closestDist = Infinity;

      for (const [page, el] of pageRefs.current.entries()) {
        const rect = el.getBoundingClientRect();
        const dist = Math.abs(rect.top - midY);
        if (dist < closestDist) {
          closestDist = dist;
          closest = page;
        }
      }

      setCurrentPage(closest);
    }

    viewport.addEventListener("scroll", onScroll, { passive: true });
    return () => viewport.removeEventListener("scroll", onScroll);
  }, [numPages]);

  const scrollToPage = useCallback((page: number) => {
    const viewport = viewportRef.current;
    const el = pageRefs.current.get(page);
    if (viewport && el) {
      const top = el.offsetTop - viewport.offsetTop;
      viewport.scrollTo({ top, behavior: "smooth" });
    }
  }, []);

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
    zoomIn: () => setScale((s) => Math.min(MAX_SCALE, s + SCALE_STEP)),
    zoomOut: () => setScale((s) => Math.max(MIN_SCALE, s - SCALE_STEP)),
    rotate: () => setRotation((r) => (r + 90) % 360),
    getPage: () => currentPage,
    getTotalPages: () => numPages,
    getScale: () => scale,
  }), [currentPage, numPages, scale, scrollToPage]);

  useEffect(() => {
    setCurrentPage(1);
    const viewport = viewportRef.current;
    if (viewport) viewport.scrollTo({ top: 0 });
  }, [fileUrl]);

  return (
    <ScrollArea
      ref={rootRef}
      className={`h-full ${className ?? ""}`}
    >
      <div className="flex flex-col items-center gap-4 p-4">
        <Suspense
          fallback={
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner data-icon="inline-start" />
              Loading PDF...
            </div>
          }
        >
          <PdfDocument
            fileUrl={fileUrl}
            scale={scale}
            rotation={rotation}
            onDocumentLoad={onDocumentLoad}
            onPageRef={(page, el) => {
              if (el) pageRefs.current.set(page, el);
              else pageRefs.current.delete(page);
            }}
          />
        </Suspense>
      </div>
    </ScrollArea>
  );
});
