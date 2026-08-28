"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { ButtonGroup } from "@/shared/components/ui/button-group";
import { PdfViewer, type PdfViewerHandle } from "@/shared/components/pdf-viewer";
import { Minus, Plus, Download, FileText } from "lucide-react";

type Props = {
  pdfUrl: string;
  courseCode: string;
  title: string;
  programOrCurriculum?: string;
  academicYear: string;
  semester: string;
  units?: number | null;
};

export function PublicSyllabusDocumentViewer({
  pdfUrl,
  courseCode,
  title,
  programOrCurriculum,
  academicYear,
  semester,
  units,
}: Props) {
  const viewerRef = useRef<PdfViewerHandle>(null);
  const [scale, setScale] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    const interval = setInterval(() => {
      const h = viewerRef.current;
      if (!h) return;
      setScale(h.getScale());
      setCurrentPage(h.getPage());
      setTotalPages(h.getTotalPages());
    }, 200);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="flex flex-1 flex-col overflow-hidden min-h-screen bg-neutral-50 dark:bg-neutral-950 text-foreground">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur-md px-4 sm:px-8 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="rounded-lg bg-primary/10 p-2 text-primary border border-primary/20 shrink-0">
            <FileText className="size-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-primary text-primary-foreground">
                {courseCode}
              </span>
              <h1 className="text-sm font-semibold truncate text-foreground">
                {title}
              </h1>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5 truncate">
              {programOrCurriculum ? `${programOrCurriculum} • ` : ""}
              AY {academicYear} • {semester}
              {units ? ` • ${units} Units` : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 self-end sm:self-auto">
          {/* Zoom & Page Controls */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono text-muted-foreground hidden sm:inline">
              Page {currentPage} of {totalPages || 1}
            </span>
            <ButtonGroup>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-8"
                onClick={() => viewerRef.current?.zoomOut()}
                aria-label="Zoom out"
              >
                <Minus className="size-3.5" />
              </Button>
              <span className="flex w-12 items-center justify-center text-xs font-medium tabular-nums text-foreground border-y bg-background px-1">
                {Math.round(scale * 100)}%
              </span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-8"
                onClick={() => viewerRef.current?.zoomIn()}
                aria-label="Zoom in"
              >
                <Plus className="size-3.5" />
              </Button>
            </ButtonGroup>
          </div>

          <a
            href={pdfUrl}
            download
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground px-3.5 py-1.5 text-xs font-medium hover:bg-primary/90 transition-colors shadow-xs"
          >
            <Download className="size-3.5" />
            <span className="hidden sm:inline">Download PDF</span>
          </a>
        </div>
      </header>

      {/* Main Document Viewer */}
      <main className="flex-1 flex flex-col p-2 sm:p-6 max-w-6xl w-full mx-auto min-h-0">
        <div className="flex-1 w-full rounded-xl border bg-card shadow-xs overflow-hidden flex flex-col min-h-[82vh]">
          <PdfViewer ref={viewerRef} fileUrl={pdfUrl} className="h-full min-h-[82vh]" />
        </div>
      </main>
    </div>
  );
}
