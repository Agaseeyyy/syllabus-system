"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { Document, Page, useDocumentContext, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import "./pdf-viewer.css";
import type { CommentAnchor, PdfComment } from "@/shared/types/approval";
import { CommentLayer } from "./comment-layer";

pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

interface PdfDocumentProps {
  fileUrl: string;
  comments?: PdfComment[];
  commentEnabled?: boolean;
  onCommentSubmit?: (anchor: CommentAnchor, message: string) => void;
  onLoadSuccess?: (numPages: number) => void;
  onLoadError?: (error: Error) => void;
  onPageWidthChange?: (width: number) => void;
  onScrollApi?: (api: { scrollPageIntoView: (args: { pageNumber: number }) => void }) => void;
  scale?: number;
}

type DocumentHandle = {
  viewer?: React.RefObject<{
    scrollPageIntoView: (args: { pageNumber: number }) => void;
  } | null>;
};

export function PdfDocument({
  fileUrl,
  comments = [],
  commentEnabled = false,
  onCommentSubmit,
  onLoadSuccess,
  onLoadError,
  onPageWidthChange,
  onScrollApi,
  scale = 1,
}: PdfDocumentProps) {
  const documentRef = useRef<DocumentHandle>(null);

  const onDocumentLoadSuccess = useCallback(
    ({ numPages }: { numPages: number }) => {
      onLoadSuccess?.(numPages);
    },
    [onLoadSuccess],
  );

  useEffect(() => {
    if (!onScrollApi) return;
    onScrollApi({
      scrollPageIntoView: (args) => {
        documentRef.current?.viewer?.current?.scrollPageIntoView(args);
      },
    });
  }, [onScrollApi]);

  return (
    <Document
      ref={documentRef as React.Ref<never>}
      file={fileUrl}
      onLoadSuccess={onDocumentLoadSuccess}
      onLoadError={onLoadError}
      loading={null}
      className="w-fit min-w-full flex flex-col items-center gap-4"
    >
      <PageRenderer
        comments={comments}
        commentEnabled={commentEnabled}
        onCommentSubmit={onCommentSubmit}
        onPageWidthChange={onPageWidthChange}
        scale={scale}
      />
    </Document>
  );
}

function PageRenderer({
  comments,
  commentEnabled,
  onCommentSubmit,
  onPageWidthChange,
  scale = 1,
}: {
  comments?: PdfComment[];
  commentEnabled?: boolean;
  onCommentSubmit?: (anchor: CommentAnchor, message: string) => void;
  onPageWidthChange?: (width: number) => void;
  scale?: number;
}) {
  const docContext = useDocumentContext();
  const numPages =
    docContext?.pdf &&
    typeof docContext.pdf === "object" &&
    "numPages" in docContext.pdf
      ? (docContext.pdf as { numPages: number }).numPages
      : 0;

  useEffect(() => {
    if (!docContext?.pdf || typeof docContext.pdf !== "object") return;
    const proxy = docContext.pdf as { getPage: (n: number) => Promise<unknown> };
    proxy
      .getPage(1)
      .then((page) => {
        const viewport = (page as { getViewport: (opts: { scale: number }) => { width: number } }).getViewport({
          scale: 1,
        });
        onPageWidthChange?.(viewport.width);
      })
      .catch(() => {});
  }, [docContext?.pdf, onPageWidthChange]);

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
          scale={scale}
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
  scale = 1,
}: {
  pageNum: number;
  comments: PdfComment[];
  commentEnabled?: boolean;
  onCommentSubmit?: (anchor: CommentAnchor, message: string) => void;
  scale?: number;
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
        scale={scale}
        renderTextLayer={true}
        renderAnnotationLayer={true}
      />
      <CommentLayer
        containerRef={pageElRef}
        pageNumber={pageNum}
        comments={comments}
        enabled={commentEnabled}
        scale={scale}
        onCommentSubmit={onCommentSubmit}
      />
    </div>
  );
}
