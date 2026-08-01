"use client";

import { useMemo, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CheckCircle2Icon,
  PencilIcon,
  SendIcon,
} from "lucide-react";

import { Button } from "@/shared/components/ui/button";

import { WorkspaceLayout } from "@/modules/review/components/workspace/workspace-layout";
import {
  type ActivityLog,
  type CommentAnchor,
  type PdfComment,
  type RevisionNote,
  approveSyllabus,
  fetchComments,
  requestRevision,
  submitSyllabus,
} from "@/modules/syllabus/actions/approval.action";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";

type DraftComment = {
  id: string;
  anchor: CommentAnchor;
  message: string;
};

export function ProgramChairReviewWorkspace({
  syllabi,
  previewUrl,
}: {
  syllabi: SyllabusDraft;
  previewUrl?: string;
}) {
  const router = useRouter();
  const id = syllabi.id;
  const status = syllabi.status;
  const [submitting, setSubmitting] = useState(false);
  const [comments, setComments] = useState<ActivityLog[]>([]);
  const [draftComments, setDraftComments] = useState<DraftComment[]>([]);

  const isEditable = status === "DRAFT" || status === "REVISION";
  const isPending = status === "PENDING";

  const [pdfBuffer, setPdfBuffer] = useState<Uint8Array | undefined>(undefined);
  const [pdfError, setPdfError] = useState<string | undefined>(undefined);
  const [pdfLoading, setPdfLoading] = useState(false);

  useEffect(() => {
    if (!previewUrl) return;
    setPdfLoading(true);
    fetch(previewUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: syllabi.contents }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const text = await res.text().catch(() => res.statusText);
          setPdfError(`Failed to generate preview: ${res.status} ${text.slice(0, 300)}`);
          return;
        }
        const buffer = await res.arrayBuffer();
        setPdfBuffer(new Uint8Array(buffer));
      })
      .catch((err) => {
        setPdfError(err instanceof Error ? err.message : "Network error");
      })
      .finally(() => setPdfLoading(false));
  }, [previewUrl]);
  useEffect(() => {
    if (!id) return;
    fetchComments(id).then(setComments);
  }, [id]);

  // Draft comments render as highlights alongside persisted ones.
  const viewerComments = useMemo<PdfComment[]>(() => {
    const drafts: PdfComment[] = draftComments.map((d) => ({
      id: d.id,
      note: d.message,
      anchorJson: d.anchor,
    }));
    return [...comments, ...drafts];
  }, [comments, draftComments]);

  async function handleSubmit() {
    setSubmitting(true);
    const result = await submitSyllabus(id);
    setSubmitting(false);
    if (result.ok) {
      toast.success("Submitted for review");
      router.refresh();
    } else {
      toast.error(result.error ?? "Submission failed");
    }
  }

  async function handleApprove() {
    setSubmitting(true);
    const result = await approveSyllabus(id);
    setSubmitting(false);
    if (result.ok) {
      toast.success("Syllabus approved");
      router.refresh();
    } else {
      toast.error(result.error ?? "Approval failed");
    }
  }

  function handleStageComment(anchor: CommentAnchor, message: string) {
    if (!message.trim()) return;
    setDraftComments((prev) => [
      ...prev,
      { id: crypto.randomUUID(), anchor, message: message.trim() },
    ]);
    toast.info("Comment staged — send when done reviewing");
  }

  function removeDraft(id: string) {
    setDraftComments((prev) => prev.filter((d) => d.id !== id));
  }

  async function handleSendRevision() {
    if (!draftComments.length) return;
    setSubmitting(true);
    const notes: RevisionNote[] = draftComments.map((d) => ({
      sectionPath: d.anchor.sectionPath ?? "",
      message: d.message,
      anchorJson: d.anchor,
    }));
    const result = await requestRevision(id, notes);
    setSubmitting(false);
    if (result.ok) {
      setDraftComments([]);
      toast.success(
        `Revision requested with ${notes.length} comment${notes.length > 1 ? "s" : ""}`,
      );
      const updated = await fetchComments(id);
      setComments(updated);
      router.refresh();
    } else {
      toast.error(result.error ?? "Failed to send revision request");
    }
  }

  return (
    <WorkspaceLayout
      role="program-chair"
      id={id}
      status={status}
      syllabi={syllabi}
      pdfBuffer={pdfBuffer}
      pdfError={pdfError}
      pdfLoading={pdfLoading}
      hasPreview={!!previewUrl}
      comments={viewerComments}
      commentEnabled={isPending}
      onCommentSubmit={handleStageComment}
      draftComments={draftComments}
      onRemoveDraft={removeDraft}
      footer={
        <div className="flex items-center justify-between gap-3 border-t border-border bg-background px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex size-7 items-center justify-center rounded-full bg-muted">
              <PencilIcon className="size-3.5 text-muted-foreground" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-foreground">
                Review Status
              </p>
              <p className="truncate text-[10px] text-muted-foreground">
                {isPending
                  ? draftComments.length
                    ? `${draftComments.length} comment${draftComments.length > 1 ? "s" : ""} staged — send when done`
                    : "Awaiting your decision"
                  : isEditable
                    ? "Edits allowed — submit when ready"
                    : "Reviewed"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isEditable ? (
              <Button variant="outline" size="sm" onClick={handleSubmit} disabled={submitting} className="text-xs">
                Submit
              </Button>
            ) : null}
            <Button
              size="sm"
              onClick={handleSendRevision}
              disabled={submitting || !isPending || !draftComments.length}
              className="text-xs"
            >
              <SendIcon data-icon="inline-start" className="size-3" />
              Send Revision Request
              {draftComments.length ? ` (${draftComments.length})` : ""}
            </Button>
            <Button variant="outline" size="sm" onClick={handleApprove} disabled={submitting || !isPending} className="text-xs">
              <CheckCircle2Icon data-icon="inline-start" className="size-3" />
              Approve
            </Button>
          </div>
        </div>
      }
    />
  );
}
