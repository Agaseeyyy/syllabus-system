"use client";

import { Suspense, forwardRef, useImperativeHandle, useState } from "react";
import { Spinner } from "@/shared/components/ui/spinner";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import type { ActivityLog, CommentAnchor } from "@/modules/syllabus/actions/approval.action";
import { PdfDocument } from "./pdf-document";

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
  comments?: ActivityLog[];
  commentEnabled?: boolean;
  onCommentSubmit?: (anchor: CommentAnchor, message: string) => void;
}

export const PdfViewer = forwardRef<PdfViewerHandle, PdfViewerProps>(function PdfViewer(
  { fileUrl, className, comments = [], commentEnabled = false, onCommentSubmit },
  ref,
) {
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [scale, setScale] = useState(1);

  useImperativeHandle(ref, () => ({
    goToPrevPage: () => {
      const prev = Math.max(1, currentPage - 1);
      setCurrentPage(prev);
    },
    goToNextPage: () => {
      const next = Math.min(numPages, currentPage + 1);
      setCurrentPage(next);
    },
    zoomIn: () => setScale((s) => Math.min(MAX_SCALE, s + SCALE_STEP)),
    zoomOut: () => setScale((s) => Math.max(MIN_SCALE, s - SCALE_STEP)),
    rotate: () => {},
    getPage: () => currentPage,
    getTotalPages: () => numPages,
    getScale: () => scale,
  }), [currentPage, numPages, scale]);

  return (
    <ScrollArea
      className={`h-full ${className ?? ""}`}
    >
      <div className="flex flex-col items-center gap-4 p-4">
        <PdfDocument
          fileUrl={fileUrl}
          comments={comments}
          commentEnabled={commentEnabled}
          onCommentSubmit={onCommentSubmit}
        />
      </div>
    </ScrollArea>
  );
});
