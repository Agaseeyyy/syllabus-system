"use client";

import type { ReactNode } from "react";
import { useRef, useState } from "react";

import type { WorkspaceRole } from "@/modules/review/types/workspace";
import { SyllabusDocumentViewer } from "./syllabus-document-viewer";
import { RepositoryDocumentViewer } from "@/modules/repository/components/repository-document-viewer";
import type { PdfViewerHandle } from "@/shared/components/pdf-viewer";
import type { PdfBuffer } from "@/modules/repository/utils/pdf-helpers";
import { WorkspaceHeader } from "./workspace-header";
import { WorkspaceLeftPanel } from "./workspace-left-panel";
import { PdfPaneSkeleton } from "@/modules/repository/components/pdf-pane-skeleton";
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
}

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
}: WorkspaceLayoutProps) {
  const [checkedItems, setCheckedItems] = useState<string[]>([]);
  const [rejectReason, setRejectReason] = useState("");
  const viewerRef = useRef<PdfViewerHandle>(null);

  function toggleItem(id: string) {
    setCheckedItems((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id],
    );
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
  };
  const renderFooter = footer !== undefined && footer !== null;

  return (
    <div className="flex h-svh flex-col overflow-hidden bg-background">
      <WorkspaceHeader
        {...panelProps}
        viewerRef={viewerRef}
        courseCode={syllabi?.course.courseCode}
        courseTitle={syllabi?.course.title}
        submittedBy={syllabi?.creator?.name}
        instructors={syllabi?.instructors}
      />

      <div className="flex min-h-0 flex-1">
        <WorkspaceLeftPanel {...panelProps} />

        <div className="flex min-w-0 flex-1 overflow-hidden">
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
            />
          ) : pdfError ? (
            <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-destructive">
              Preview failed: {pdfError}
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
