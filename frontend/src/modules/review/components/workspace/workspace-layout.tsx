"use client";

import type { ReactNode } from "react";
import { useRef, useState, useCallback, useEffect } from "react";

import type { WorkspaceRole } from "@/modules/review/types/workspace";
import { SyllabusDocumentViewer } from "./syllabus-document-viewer";
import { RepositoryDocumentViewer } from "@/shared/components/document-viewer/repository-document-viewer";
import type { PdfViewerHandle } from "@/shared/components/pdf-viewer";
import { printPdfBuffer, type PdfBuffer } from "@/shared/utils/pdf-helpers";
import { toast } from "sonner";
import type { DownloadFormat } from "@/shared/types/download";
import { downloadDocument, filenameFromHeader } from "@/shared/utils/download-document";
import { API_ORIGIN } from "@/shared/constants/api";
import { usePdfPreview } from "@/modules/review/hooks/use-pdf-preview";
import { WorkspaceHeader } from "./workspace-header";
import { WorkspaceLeftPanel } from "./workspace-left-panel";
import { PdfPaneSkeleton } from "@/shared/components/pdf-pane-skeleton";
import { Button } from "@/shared/components/ui/button";
import { FileWarning, Maximize2 } from "lucide-react";
import { DocPreviewModal } from "@/shared/components/document-viewer/doc-preview-modal";
import type { SyllabusDraft } from "@/shared/types/syllabus";
import type { ActivityLog, CommentAnchor, PdfComment } from "@/shared/types/approval";
import type { DraftComment } from "@/modules/review/types/workspace";

interface WorkspaceLayoutProps {
  role: WorkspaceRole;
  footer?: ReactNode;
  id?: string;
  status?: string;
  syllabi?: SyllabusDraft;
  activity?: ActivityLog[] | Promise<ActivityLog[]>;
  previewUrl?: string;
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
  /** Desktop left panel override (e.g. instructor revision comments). */
  leftPanel?: ReactNode;
  /** Mobile sheet body for the left panel (e.g. instructor revision comments). */
  mobilePanel?: ReactNode;
  /** Switches the instructor workspace from view to edit mode. */
  onEdit?: () => void;
  /** Editor route for the dean-staff workspace "Edit syllabus" header action. */
  editHref?: string;
  /** Owner-only controls or comparison actions added to the workspace header. */
  headerActions?: React.ReactNode;
  canManageSyllabus?: boolean;
  canEdit?: boolean;
  compareBufferData?: PdfBuffer;
  compareLoading?: boolean;
  compareError?: string;
  compareMode?: boolean;
}

const STEP_TARGETS: Record<string, string> = {
  preview: "print-preview",
};

export function WorkspaceLayout({
  role,
  footer,
  id,
  status,
  syllabi,
  activity,
  previewUrl,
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
  leftPanel,
  mobilePanel,
  onEdit,
  editHref,
  headerActions,
  canManageSyllabus = true,
  canEdit = canManageSyllabus,
  compareBufferData,
  compareLoading = false,
  compareError,
  compareMode: comparisonRequested = false,
}: WorkspaceLayoutProps) {
  // Staff export toggle (internal review = staff export): highlights on by
  // default. It is declared before the preview hook because the rendered
  // preview IS the downloaded PDF for the "pdf" format.
  const [includeAnnotations, setIncludeAnnotations] = useState(true);
  const fetched = usePdfPreview(
    previewUrl,
    syllabi?.contents ?? {},
    id,
    syllabi?.template?.id,
    includeAnnotations,
  );
  const buffer = previewUrl ? fetched.buffer : pdfBuffer;
  const previewError = previewUrl ? fetched.error : pdfError;
  const loading = previewUrl ? fetched.loading : pdfLoading;
  const retry = previewUrl ? fetched.retry : onPdfRetry;
  // A pdf.js render failure (bytes fetched, document unloadable) lands here
  // so the pane degrades to the same Preview-unavailable fallback below.
  const [viewerLoadError, setViewerLoadError] = useState<string | undefined>(undefined);
  useEffect(() => {
    setViewerLoadError(undefined);
  }, [buffer]);
  const displayError = viewerLoadError ?? previewError;
  const [rejectReason, setRejectReason] = useState("");
  const [downloadingFormat, setDownloadingFormat] =
    useState<DownloadFormat | null>(null);
  const [pdfState, setPdfState] = useState({ page: 0, total: 0, scale: 1 });
  const viewerRef = useRef<PdfViewerHandle>(null);
  const [enlarged, setEnlarged] = useState(false);
  const compareMode = comparisonRequested || Boolean(compareBufferData || compareLoading || compareError);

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

  function handlePrint() {
    if (!buffer) return;
    printPdfBuffer(buffer);
  }

  async function handleDownload(format: DownloadFormat) {
    if (!id || !syllabi) {
      toast.error("Syllabus not ready yet. Try again in a moment.");
      return;
    }
    setDownloadingFormat(format);

    const courseCode = syllabi.course.courseCode;

    try {
      await downloadDocument({
        format,
        pdfBuffer: buffer,
        pdfFilename: `${courseCode ?? "syllabus"}.pdf`,
        fetchDocx: async () => {
          // Direct client REST by design (server-first-frontend §4, Channel 2):
          // binary DOCX transfer feeding an immediate download, not a mutation
          // that any cacheTag'd view reads back.
          const res = await fetch(
            `${API_ORIGIN}/api/v1/templates/${syllabi.template.id}/export`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
              body: JSON.stringify({ syllabus: syllabi.contents, annotations: includeAnnotations, programId: syllabi.programId }),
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
    rejectReason,
    onRejectReasonChange: setRejectReason,
    id,
    status,
    activity,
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
    <div className="flex h-svh flex-col overflow-hidden bg-background print:h-auto print:overflow-visible">
      <div className="print:hidden">
        <WorkspaceHeader
          {...panelProps}
          annotations={{ checked: includeAnnotations, onCheckedChange: setIncludeAnnotations }}
          viewerRef={viewerRef}
          courseCode={syllabi?.course.courseCode}
          courseTitle={syllabi?.course.title}
          submittedBy={syllabi?.creator?.name}
          instructors={syllabi?.instructors}
          isPublic={syllabi?.isPublic}
          publicShareToken={syllabi?.publicShareToken}
          onPrint={handlePrint}
          onDownload={handleDownload}
          downloadingFormat={downloadingFormat}
          pdfReady={!!buffer}
          pdfState={pdfState}
          mobilePanel={mobilePanel}
          compareMode={compareMode}
          onEdit={onEdit}
          editHref={editHref}
          headerActions={headerActions}
          canManageSyllabus={canManageSyllabus}
          canEdit={canEdit}
        />
      </div>

      <div className="flex min-h-0 flex-1 print:block print:min-h-0">
        {!compareMode ? (
          <div className="print:hidden">
            {leftPanel ?? <WorkspaceLeftPanel {...panelProps} />}
          </div>
        ) : null}

        <div
          id="print-preview"
          className="relative flex min-w-0 flex-1 overflow-hidden print:overflow-visible"
        >
          {buffer && !loading && !compareMode && !viewerLoadError ? (
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setEnlarged(true)}
              aria-label="Enlarge preview"
              title="Enlarge preview"
              className="absolute right-3 top-3 z-10 size-8 cursor-pointer"
            >
              <Maximize2 className="size-4" />
            </Button>
          ) : null}
          {loading && !buffer ? (
            <PdfPaneSkeleton />
          ) : buffer && !viewerLoadError ? (
            <RepositoryDocumentViewer
              bufferData={buffer}
              compareBufferData={compareBufferData}
              compare={compareMode}
              compareLoading={compareLoading}
              compareError={compareError}
              error={previewError}
              viewerRef={viewerRef}
              comments={comments}
              commentEnabled={commentEnabled}
              onCommentSubmit={onCommentSubmit}
              onPageChange={handlePageChange}
              onLoadError={(err) => setViewerLoadError(err.message)}
            />
          ) : displayError ? (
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
                {retry && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setViewerLoadError(undefined);
                      retry();
                    }}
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
        <div className="shrink-0 print:hidden">{footer}</div>
      ) : null}

      <DocPreviewModal
        open={enlarged}
        onOpenChange={setEnlarged}
        buffer={buffer}
        loading={loading}
        error={previewError}
        title="Syllabus Preview"
      />
    </div>
  );
}
