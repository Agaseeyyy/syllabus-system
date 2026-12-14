"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2Icon } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Label } from "@/shared/components/ui/label";
import { Textarea } from "@/shared/components/ui/textarea";
import { useSidebar } from "@/shared/components/ui/sidebar";

import { WorkspaceLayout } from "@/modules/review/components/workspace/workspace-layout";
import { AnnotationCoverageSummary } from "@/modules/review/components/workspace/annotation-coverage-summary";
import { ReviewWorkspaceFooter } from "@/modules/review/components/workspace/review-workspace-footer";
import { usePdfPreview } from "@/modules/review/hooks/use-pdf-preview";
import { useStagedCommentGuard } from "@/modules/review/hooks/use-staged-comment-guard";
import { approveSyllabus } from "@/modules/review/actions/approve-syllabus.action";
import { requestRevision } from "@/modules/syllabus/server-actions";
import type {
  ActivityLog,
  CommentAnchor,
  PdfComment,
  RevisionNote,
} from "@/shared/types/approval";
import type { SyllabusDraft } from "@/shared/types/syllabus";
import type { AnnotationDimensionConfig } from "@syllabus-system/shared";

type DraftComment = {
  id: string;
  anchor: CommentAnchor;
  message: string;
};

export function ProgramChairReviewWorkspace({
  syllabi,
  previewUrl,
  nextId,
  initialComments,
  activity,
  annotationDimensions,
}: {
  syllabi: SyllabusDraft;
  previewUrl?: string;
  nextId?: string;
  initialComments: ActivityLog[];
  /** Server-started promise; unwrapped with `use()` inside the panel's
   * Suspense boundary so the activity log streams after the shell. */
  activity: Promise<ActivityLog[]>;
  annotationDimensions?: AnnotationDimensionConfig[];
}) {
  const router = useRouter();
  const { setOpen: setSidebarOpen } = useSidebar();
  const id = syllabi.id;
  const status = syllabi.checkedAt ? "Checked" : syllabi.status;
  // One transition per mutation: an in-flight approval must not disable the
  // revision flow (and vice versa).
  const [isApproving, startApproveTransition] = useTransition();
  const [isRequestingRevision, startRevisionTransition] = useTransition();
  const [draftComments, setDraftComments] = useState<DraftComment[]>([]);
  const [approveOpen, setApproveOpen] = useState(false);
  const [approveNote, setApproveNote] = useState("");

  const { buffer: pdfBuffer, error: pdfError, loading: pdfLoading, retry: retryPdf } =
    usePdfPreview(previewUrl, syllabi.contents, syllabi.id, syllabi.template.id);
  const { markNavigating } = useStagedCommentGuard(draftComments.length > 0);

  useEffect(() => {
    setSidebarOpen(false);
    return () => setSidebarOpen(true);
  }, [setSidebarOpen]);

  const isPending = status === "PENDING";

  // Draft comments render as highlights alongside persisted ones.
  const viewerComments = useMemo<PdfComment[]>(() => {
    const drafts: PdfComment[] = draftComments.map((d) => ({
      id: d.id,
      note: d.message,
      anchorJson: d.anchor,
    }));
    return [...initialComments, ...drafts];
  }, [initialComments, draftComments]);

  function handleApprove() {
    startApproveTransition(async () => {
      const result = await approveSyllabus(id, approveNote.trim() || undefined);
      if (result.ok) {
        toast.success("Syllabus approved");
        setApproveOpen(false);
        setApproveNote("");
        markNavigating();
        router.push(nextId ? `/program-chair/review-queue/${nextId}` : "/program-chair/review-queue");
      } else {
        toast.error(result.error ?? "Approval failed");
      }
    });
  }

  function handleStageComment(anchor: CommentAnchor, message: string) {
    if (!message.trim()) return;
    setDraftComments((prev) => [
      ...prev,
      { id: crypto.randomUUID(), anchor, message: message.trim() },
    ]);
    toast.info("Comment staged, send when done reviewing");
  }

  function removeDraft(id: string) {
    setDraftComments((prev) => prev.filter((d) => d.id !== id));
  }

  function handleSendRevision() {
    if (!draftComments.length) return;
    startRevisionTransition(async () => {
      const notes: RevisionNote[] = draftComments.map((d) => ({
        sectionPath: d.anchor.sectionPath ?? "",
        message: d.message,
        anchorJson: d.anchor,
      }));
      const result = await requestRevision(id, notes);
      if (result.ok) {
        setDraftComments([]);
        toast.success(
          `Revision requested with ${notes.length} comment${notes.length > 1 ? "s" : ""}`,
        );
        markNavigating();
        router.refresh();
      } else {
        toast.error(result.error ?? "Failed to send revision request");
      }
    });
  }

  return (
    <>
      <WorkspaceLayout
        role="program-chair"
        id={id}
        status={status}
        syllabi={syllabi}
        activity={activity}
        pdfBuffer={pdfBuffer}
        pdfError={pdfError}
        pdfLoading={pdfLoading}
        hasPreview={!!previewUrl}
        onPdfRetry={retryPdf}
        comments={viewerComments}
        commentEnabled={isPending}
        onCommentSubmit={handleStageComment}
        draftComments={draftComments}
        onRemoveDraft={removeDraft}
        footer={
          <ReviewWorkspaceFooter
            highlights={<AnnotationCoverageSummary contents={syllabi.contents} dimensions={annotationDimensions} />}
            status={status}
            isPending={isPending}
            draftCommentCount={draftComments.length}
            submitting={isRequestingRevision}
            onSendRevision={handleSendRevision}
            onApprove={() => setApproveOpen(true)}
          />
        }
      />

      <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Approve syllabus</DialogTitle>
            <DialogDescription>
              Approving sends this syllabus to the Print Queue for format and
              standards review. Confirm the details before you sign off.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1 rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm">
            <p className="font-medium text-foreground">
              {syllabi.course.courseCode} · {syllabi.course.title}
            </p>
            <p className="text-muted-foreground">
              Submitted by {syllabi.creator?.name ?? "Unknown"}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="approve-note">
              Note (optional)
            </Label>
            <Textarea
              id="approve-note"
              value={approveNote}
              onChange={(e) => setApproveNote(e.target.value)}
              placeholder="Approval notes for the record…"
              className="min-h-20 resize-none"
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setApproveOpen(false);
                setApproveNote("");
              }}
              disabled={isApproving}
            >
              Cancel
            </Button>
            <Button onClick={handleApprove} disabled={isApproving}>
              <CheckCircle2Icon data-icon="inline-start" />
              {isApproving ? "Approving…" : "Approve"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
