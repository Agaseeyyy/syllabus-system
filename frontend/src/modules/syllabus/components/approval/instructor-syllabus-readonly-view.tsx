"use client";

import { PencilIcon } from "lucide-react";

import { Card } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { StatusBadge } from "@/shared/components/data-display/status-badge";
import { RepositoryDocumentViewer } from "@/shared/components/document-viewer/repository-document-viewer";
import { usePdfPreview } from "@/modules/review/hooks/use-pdf-preview";

import { InstructorRevisionComments } from "@/modules/syllabus/components/approval/instructor-revision-comments";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";
import type { ActivityLog } from "@/shared/types/approval";

function scrollToComment(commentId: string) {
  const el = document.getElementById(`comment-${commentId}`);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.remove("comment-highlight-flash");
  void el.offsetWidth;
  el.classList.add("comment-highlight-flash");
  window.setTimeout(() => el.classList.remove("comment-highlight-flash"), 1400);
}

interface InstructorSyllabusReadonlyViewProps {
  syllabi: SyllabusDraft;
  initialComments: ActivityLog[];
  statusLabel: string;
  description: string;
  onEdit?: () => void;
}

export function InstructorSyllabusReadonlyView({
  syllabi,
  initialComments,
  statusLabel,
  description,
  onEdit,
}: InstructorSyllabusReadonlyViewProps) {
  const previewUrl = `/pdf/syllabus/${syllabi.id}/preview`;
  const { buffer, error, loading } = usePdfPreview(
    previewUrl,
    syllabi.contents,
    syllabi.id,
    syllabi.template.id,
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-medium tracking-tight text-foreground">
            {statusLabel} Syllabus
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {onEdit && (
            <Button variant="outline" size="sm" onClick={onEdit}>
              <PencilIcon className="size-3.5" />
              Edit syllabus
            </Button>
          )}
          <StatusBadge status={statusLabel} className="mt-1" />
        </div>
      </div>

      <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1 lg:flex-row">
        <Card className="min-h-80 min-w-0 flex-1 overflow-hidden p-0">
          <RepositoryDocumentViewer
            bufferData={buffer}
            isLoading={loading}
            error={error}
            comments={initialComments}
            commentEnabled={false}
          />
        </Card>

        <Card className="flex max-h-80 w-full shrink-0 flex-col overflow-hidden p-3 lg:max-h-none lg:w-80">
          <p className="mb-2 text-sm font-semibold text-foreground">
            Revision Comments
          </p>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <InstructorRevisionComments
              id={syllabi.id}
              status={syllabi.status}
              canResolve={false}
              initialComments={initialComments}
              onJumpToComment={scrollToComment}
            />
          </div>
        </Card>
      </div>
    </div>
  );
}
