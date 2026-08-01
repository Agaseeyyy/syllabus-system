"use client";

import type { ReactNode } from "react";
import { useRef, useState } from "react";

import type { WorkspaceRole } from "@/modules/review/types/workspace";
import { SyllabusDocumentViewer } from "./syllabus-document-viewer";
import { RepositoryDocumentViewer } from "@/modules/repository/components/repository-document-viewer";
import type { PdfViewerHandle } from "@/shared/components/pdf-viewer";
import type { PdfBuffer } from "@/modules/repository/utils/pdf-helpers";
import type { EditableSyllabusSection } from "@/modules/syllabus/types/editor";
import { WorkspaceHeader } from "./workspace-header";
import { WorkspaceLeftPanel } from "./workspace-left-panel";
import { WorkspaceReviewFooter } from "./workspace-review-footer";
import { Skeleton } from "@/shared/components/ui/skeleton";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";
import type { ActivityLog, CommentAnchor } from "@/modules/syllabus/actions/approval.action";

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
  sections?: EditableSyllabusSection[];
  openSectionPaths?: Set<string>;
  onComment?: (path: string) => void;
  comments?: ActivityLog[];
  commentEnabled?: boolean;
  onCommentSubmit?: (anchor: CommentAnchor, message: string) => void;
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
  sections,
  openSectionPaths,
  onComment,
  comments = [],
  commentEnabled = false,
  onCommentSubmit,
}: WorkspaceLayoutProps) {
  const [checkedItems, setCheckedItems] = useState<string[]>([]);
  const [rejectReason, setRejectReason] = useState("");
  const viewerRef = useRef<PdfViewerHandle>(null);

  function toggleItem(id: string) {
    setCheckedItems((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id],
    );
  }

  const checkedCount = checkedItems.length;
  const panelProps = {
    role,
    checkedItems,
    rejectReason,
    onToggleItem: toggleItem,
    onRejectReasonChange: setRejectReason,
    id,
    status,
    sections,
    openSectionPaths,
    onComment,
  };
  const renderFooter = footer === undefined ? role === "program-chair" : footer !== null;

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
            <div className="flex flex-1 overflow-auto bg-muted/40">
              <div className="mx-auto flex w-full flex-col gap-0 py-4">
                {[1, 2].map((page) => (
                  <div key={page} className="mx-auto w-full max-w-[800px] bg-white shadow-md">
                    <div className="flex border-b border-border">
                      <div className="w-2/5 border-r border-border p-4">
                        <Skeleton className="mb-2 h-6 w-6 rounded-full" />
                        <Skeleton className="mb-1 h-3 w-48" />
                        <Skeleton className="mb-3 h-2 w-36" />
                        <Skeleton className="mb-1 h-2 w-full" />
                        <Skeleton className="mb-1 h-2 w-full" />
                        <Skeleton className="mb-1 h-2 w-3/4" />
                        <Skeleton className="mb-3 h-2 w-full" />
                        <Skeleton className="mb-1 h-2.5 w-20" />
                        <Skeleton className="mb-1 h-2 w-full" />
                        <Skeleton className="mb-1 h-2 w-full" />
                        <Skeleton className="mb-1 h-2 w-2/3" />
                        <Skeleton className="mb-3 h-2 w-full" />
                        <Skeleton className="mb-1 h-2.5 w-24" />
                        <Skeleton className="mb-1 h-2 w-full" />
                        <Skeleton className="mb-1 h-2 w-5/6" />
                      </div>
                      <div className="w-3/5 p-5">
                        <Skeleton className="mx-auto mb-2 h-8 w-8 rounded" />
                        <Skeleton className="mx-auto mb-1 h-3 w-52" />
                        <Skeleton className="mx-auto mb-4 h-2 w-40" />
                        <Skeleton className="mx-auto mb-1 h-4 w-20" />
                        <Skeleton className="mx-auto mb-1 h-3 w-44" />
                        <Skeleton className="mx-auto mb-4 h-2 w-36" />
                        <Skeleton className="mb-2 h-4 w-36" />
                        <div className="space-y-1.5">
                          {['w-28', 'w-24', 'w-32', 'w-20', 'w-40', 'w-28', 'w-36', 'w-44', 'w-20'].map((w, i) => (
                            <div key={i} className="flex gap-2">
                              <Skeleton className={`h-3 shrink-0 ${w}`} />
                              <Skeleton className="h-3 w-4" />
                              <Skeleton className="h-3 flex-1" />
                            </div>
                          ))}
                        </div>
                        <Skeleton className="mt-3 h-3 w-full" />
                        <Skeleton className="mt-1 h-3 w-full" />
                        <Skeleton className="mt-1 h-3 w-3/4" />
                      </div>
                    </div>
                    <div className="flex items-center justify-between border-t border-border px-5 py-2">
                      <Skeleton className="h-2 w-32" />
                      <Skeleton className="h-2 w-12" />
                      <Skeleton className="h-2 w-16" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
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
        <div className="shrink-0">
          {footer !== undefined ? footer : <WorkspaceReviewFooter checkedCount={checkedCount} />}
        </div>
      ) : null}
    </div>
  );
}
