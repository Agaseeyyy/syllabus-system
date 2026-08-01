"use client";

import { useCallback, useMemo, useRef } from "react";
import { Document, Page, useDocumentContext, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import "./pdf-viewer.css";
import type { ActivityLog, CommentAnchor } from "@/modules/syllabus/actions/approval.action";
import { CommentLayer } from "./comment-layer";

pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

interface PdfDocumentProps {
  fileUrl: string;
  comments?: ActivityLog[];
  commentEnabled?: boolean;
  onCommentSubmit?: (anchor: CommentAnchor, message: string) => void;
}

export function PdfDocument({
  fileUrl,
  comments = [],
  commentEnabled = false,
  onCommentSubmit,
}: PdfDocumentProps) {
  const onDocumentLoadSuccess = useCallback(
    ({ numPages }: { numPages: number }) => {
      // no-op for now, could propagate to parent
    },
    [],
  );

  return (
    <Document
      file={fileUrl}
      onLoadSuccess={onDocumentLoadSuccess}
      loading={null}
      className="flex flex-col items-center gap-4"
    >
      <PageRenderer
        comments={comments}
        commentEnabled={commentEnabled}
        onCommentSubmit={onCommentSubmit}
      />
    </Document>
  );
}

function PageRenderer({
  comments,
  commentEnabled,
  onCommentSubmit,
}: {
  comments?: ActivityLog[];
  commentEnabled?: boolean;
  onCommentSubmit?: (anchor: CommentAnchor, message: string) => void;
}) {
  const docContext = useDocumentContext();
  const numPages =
    docContext?.pdf &&
    typeof docContext.pdf === "object" &&
    "numPages" in docContext.pdf
      ? (docContext.pdf as { numPages: number }).numPages
      : 0;

  const pages = useMemo(() => {
    if (numPages <= 0) return [];
    return Array.from({ length: numPages }, (_, i) => i + 1);
  }, [numPages]);

  return (
    <>
      {pages.map((pageNum) => (
        <PageContainer
          key={pageNum}
          pageNum={pageNum}
          comments={comments ?? []}
          commentEnabled={commentEnabled}
          onCommentSubmit={onCommentSubmit}
        />
      ))}
    </>
  );
}

function PageContainer({
  pageNum,
  comments,
  commentEnabled,
  onCommentSubmit,
}: {
  pageNum: number;
  comments: ActivityLog[];
  commentEnabled?: boolean;
  onCommentSubmit?: (anchor: CommentAnchor, message: string) => void;
}) {
  const pageElRef = useRef<HTMLDivElement>(null);

  return (
    <div
      ref={pageElRef}
      data-page={pageNum}
      className="relative bg-white shadow-sm"
    >
      <Page
        pageNumber={pageNum}
        scale={1}
        renderTextLayer={true}
        renderAnnotationLayer={true}
      />
      <CommentLayer
        containerRef={pageElRef}
        pageNumber={pageNum}
        comments={comments}
        enabled={commentEnabled}
        onCommentSubmit={onCommentSubmit}
      />
    </div>
  );
}
