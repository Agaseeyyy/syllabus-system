"use client";

import type { ReactNode } from "react";
import { useRef, useState, useCallback, useEffect } from "react";

import type { WorkspaceRole } from "@/modules/review/types/workspace";
import { SyllabusDocumentViewer } from "./syllabus-document-viewer";
import { RepositoryDocumentViewer } from "@/modules/repository/components/repository-document-viewer";
import type { PdfViewerHandle } from "@/shared/components/pdf-viewer";
import { createPdfUrl, type PdfBuffer } from "@/shared/utils/pdf-helpers";
import { toast } from "sonner";
import type { DownloadFormat } from "@/shared/types/download";
import { downloadDocument, filenameFromHeader } from "@/shared/utils/download-document";
import { WorkspaceHeader } from "./workspace-header";
import { WorkspaceLeftPanel } from "./workspace-left-panel";
import { PdfPaneSkeleton } from "@/shared/components/pdf-pane-skeleton";
import { Button } from "@/shared/components/ui/button";
import { FileWarning } from "lucide-react";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";
import type { CommentAnchor, PdfComment } from "@/modules/syllabus/actions/approval.action";
import type { DraftComment } from "@/modules/review/types/workspace";

interface WorkspaceLayoutProps {
  role: WorkspaceRole;
  footer?: ReactNode;
  id?: string;
  status?: string;
  syllabi?: SyllabusDraft;
  pdfBuffer?: PdfBuffer;
  pdfError?: string;
  pdfLoading?: boolean;
  hasPreview?: boolean;
  comments?: PdfComment[];
  commentEnabled?: boolean;
  onCommentSubmit?: (anchor: CommentAnchor, message: string) => void;
  draftComments?: DraftComment[];
  onRemoveDraft?: (id: string) => void;
  onPdfRetry?: () => void;
  step?: string;
}

const STEP_TARGETS: Record<string, string> = {
  format: "finalization-checklist",
  watermark: "finalization-release",
  preview: "finalization-preview",
};

export function WorkspaceLayout({
  role,
  footer,
  id,
  status,
  syllabi,
  pdfBuffer,
  pdfError,
  pdfLoading = false,
  hasPreview = false,
  comments = [],
  commentEnabled = false,
  onCommentSubmit,
  draftComments,
  onRemoveDraft,
  onPdfRetry,
  step,
}: WorkspaceLayoutProps) {
  const [checkedItems, setCheckedItems] = useState<string[]>([]);
  const [rejectReason, setRejectReason] = useState("");
  const [downloadingFormat, setDownloadingFormat] =
    useState<DownloadFormat | null>(null);
  const [pdfState, setPdfState] = useState({ page: 0, total: 0, scale: 1 });
  const viewerRef = useRef<PdfViewerHandle>(null);

  useEffect(() => {
    if (!step) return;
    const targetId = STEP_TARGETS[step];
    if (!targetId) return;
    const target = document.getElementById(targetId);
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.classList.add("ring-2", "ring-chart-3/50");
    const timer = setTimeout(() => {
      target.classList.remove("ring-2", "ring-chart-3/50");
    }, 2000);
    return () => clearTimeout(timer);
  }, [step]);

  function toggleItem(id: string) {
    setCheckedItems((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id],
    );
  }

  function handlePrint() {
    if (!pdfBuffer) return;
    const url = createPdfUrl(pdfBuffer);
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.src = url;
    iframe.onload = () => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    };
    document.body.appendChild(iframe);
    const onAfterPrint = () => {
      document.body.removeChild(iframe);
      URL.revokeObjectURL(url);
      window.removeEventListener("afterprint", onAfterPrint);
    };
    window.addEventListener("afterprint", onAfterPrint);
  }

  async function handleDownload(format: DownloadFormat) {
    if (!id || !syllabi) return;
    setDownloadingFormat(format);

    const courseCode = syllabi.course.courseCode;

    try {
      await downloadDocument({
        format,
        pdfBuffer,
        pdfFilename: `${courseCode ?? "syllabus"}.pdf`,
        fetchDocx: async () => {
          const res = await fetch(
            `/api/v1/templates/${syllabi.template.id}/export`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ syllabus: syllabi.contents }),
            },
          );
          if (!res.ok) {
            throw new Error("Failed to download DOCX");
          }
          return {
            blob: await res.blob(),
            filename: filenameFromHeader(
              res.headers.get("content-disposition"),
              "syllabus.docx",
            ),
          };
        },
      });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to download syllabus",
      );
    } finally {
      setDownloadingFormat(null);
    }
  }

  const panelProps = {
    role,
    checkedItems,
    rejectReason,
    onToggleItem: toggleItem,
    onRejectReasonChange: setRejectReason,
    id,
    status,
    comments,
    draftComments,
    onRemoveDraft,
    courseCode: syllabi?.course.courseCode,
    courseTitle: syllabi?.course.title,
  };
  const renderFooter = footer !== undefined && footer !== null;

  const handlePageChange = useCallback((page: number, total: number, scale: number) => {
    setPdfState((prev) => {
      if (prev.page === page && prev.total === total && prev.scale === scale) return prev;
      return { page, total, scale };
    });
  }, []);

  return (
    <div className="flex h-svh flex-col overflow-hidden bg-background">
      <WorkspaceHeader
        {...panelProps}
        viewerRef={viewerRef}
        courseCode={syllabi?.course.courseCode}
        courseTitle={syllabi?.course.title}
        submittedBy={syllabi?.creator?.name}
        instructors={syllabi?.instructors}
        onPrint={handlePrint}
        onDownload={handleDownload}
        downloadingFormat={downloadingFormat}
        pdfReady={!!pdfBuffer}
        pdfState={pdfState}
      />

      <div className="flex min-h-0 flex-1">
        <WorkspaceLeftPanel {...panelProps} />

        <div
          id="finalization-preview"
          className="flex min-w-0 flex-1 overflow-hidden"
        >
          {pdfLoading && !pdfBuffer ? (
            <PdfPaneSkeleton />
          ) : pdfBuffer ? (
            <RepositoryDocumentViewer
              bufferData={pdfBuffer}
              error={pdfError}
              viewerRef={viewerRef}
              comments={comments}
              commentEnabled={commentEnabled}
              onCommentSubmit={onCommentSubmit}
              onPageChange={handlePageChange}
            />
          ) : pdfError ? (
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
              <div className="flex flex-col items-center justify-center gap-3 border-b border-border bg-muted/40 p-6 text-center">
                <FileWarning className="size-8 text-muted-foreground" />
                <div className="flex flex-col gap-1">
                  <p className="text-sm font-medium text-foreground">
                    Preview unavailable
                  </p>
                  <p className="max-w-md text-xs text-muted-foreground">
                    The PDF preview could not be generated. Review the syllabus
                    contents below or try again.
                  </p>
                </div>
                {onPdfRetry && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onPdfRetry}
                    className="mt-1"
                  >
                    Retry
                  </Button>
                )}
              </div>
              {syllabi ? <SyllabusDocumentViewer syllabi={syllabi} /> : null}
            </div>
          ) : syllabi && !hasPreview ? (
            <SyllabusDocumentViewer syllabi={syllabi} />
          ) : null}
        </div>
      </div>

      {renderFooter ? (
        <div className="shrink-0">{footer}</div>
      ) : null}
    </div>
  );
}
