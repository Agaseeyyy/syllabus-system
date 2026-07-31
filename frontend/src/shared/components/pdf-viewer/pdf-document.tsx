"use client";

import { useCallback, useMemo } from "react";
import { Document, Page, useDocumentContext, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

interface PdfDocumentProps {
  fileUrl: string;
  scale: number;
  rotation: number;
  onDocumentLoad: (numPages: number) => void;
  onPageRef?: (page: number, el: HTMLDivElement | null) => void;
}

export function PdfDocument({
  fileUrl,
  scale,
  rotation,
  onDocumentLoad,
  onPageRef,
}: PdfDocumentProps) {
  const onDocumentLoadSuccess = useCallback(
    ({ numPages }: { numPages: number }) => {
      onDocumentLoad(numPages);
    },
    [onDocumentLoad],
  );

  return (
    <Document
      file={fileUrl}
      onLoadSuccess={onDocumentLoadSuccess}
      loading={null}
      className="flex flex-col items-center gap-4"
    >
      <PageRenderer scale={scale} rotation={rotation} onPageRef={onPageRef} />
    </Document>
  );
}

function PageRenderer({
  scale,
  rotation,
  onPageRef,
}: {
  scale: number;
  rotation: number;
  onPageRef?: (page: number, el: HTMLDivElement | null) => void;
}) {
  const docContext = useDocumentContext();
  const numPages = (docContext?.pdf && typeof docContext.pdf === 'object' && 'numPages' in docContext.pdf)
    ? (docContext.pdf as { numPages: number }).numPages
    : 0;

  const pages = useMemo(() => {
    if (numPages <= 0) return [];
    return Array.from({ length: numPages }, (_, i) => i + 1);
  }, [numPages]);

  return (
    <>
      {pages.map((pageNum) => (
        <div
          key={pageNum}
          ref={(el) => onPageRef?.(pageNum, el)}
          className="bg-white shadow-sm"
        >
          <Page
            pageNumber={pageNum}
            scale={scale}
            rotate={rotation}
            renderTextLayer={true}
            renderAnnotationLayer={true}
          />
        </div>
      ))}
    </>
  );
}
