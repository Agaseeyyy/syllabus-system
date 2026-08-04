"use client";

import { useMemo, useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CheckCircle2Icon,
  PencilIcon,
  SendIcon,
  LockIcon,
} from "lucide-react";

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
import { approveSyllabus } from "@/modules/review/actions/approve-syllabus.action";
import { requestRevision } from "@/modules/syllabus/actions/request-revision.action";
import type {
  ActivityLog,
  CommentAnchor,
  PdfComment,
  RevisionNote,
} from "@/shared/types/approval";
import type { SyllabusDraft } from "@/shared/types/syllabus";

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
}: {
  syllabi: SyllabusDraft;
  previewUrl?: string;
  nextId?: string;
  initialComments: ActivityLog[];
  activity: ActivityLog[];
}) {
  const router = useRouter();
  const { setOpen: setSidebarOpen } = useSidebar();
  const id = syllabi.id;
  const status = syllabi.status;
  const [submitting, setSubmitting] = useState(false);
  const [draftComments, setDraftComments] = useState<DraftComment[]>([]);
  const [approveOpen, setApproveOpen] = useState(false);
  const [approveNote, setApproveNote] = useState("");
  const navigatingRef = useRef(false);

  useEffect(() => {
    setSidebarOpen(false);
    return () => setSidebarOpen(true);
  }, [setSidebarOpen]);

  const isPending = status === "PENDING";
  const isLocked = !isPending;

  const [pdfBuffer, setPdfBuffer] = useState<Uint8Array | undefined>(undefined);
  const [pdfError, setPdfError] = useState<string | undefined>(undefined);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfRetryKey, setPdfRetryKey] = useState(0);

  const [prevPdfKey, setPrevPdfKey] = useState("");
  const pdfKey = `${previewUrl ?? ""}:${pdfRetryKey}`;
  if (pdfKey !== prevPdfKey) {
    setPrevPdfKey(pdfKey);
    if (previewUrl) {
      setPdfLoading(true);
      setPdfError(undefined);
    }
  }

  useEffect(() => {
    if (!previewUrl) return;
    fetch(previewUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: syllabi.contents }),
    })
      .then(async (res) => {
        if (!res.ok) {
          setPdfError(
            "Unable to generate the document preview. Please try again.",
          );
          return;
        }
        const buffer = await res.arrayBuffer();
        setPdfBuffer(new Uint8Array(buffer));
      })
      .catch((err) => {
        setPdfError(err instanceof Error ? err.message : "Network error");
      })
      .finally(() => setPdfLoading(false));
  }, [previewUrl, pdfRetryKey]);

  useEffect(() => {
    if (!draftComments.length) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [draftComments.length]);

  useEffect(() => {
    if (!draftComments.length) return;
    const handler = (e: MouseEvent) => {
      const target = (e.target as HTMLElement).closest("a[href]");
      if (target && !navigatingRef.current) {
        if (!window.confirm("You have staged comments that haven't been sent. Leave anyway?")) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      }
    };
    document.addEventListener("click", handler, true);
    return () => document.removeEventListener("click", handler, true);
  }, [draftComments.length]);

  // Draft comments render as highlights alongside persisted ones.
  const viewerComments = useMemo<PdfComment[]>(() => {
    const drafts: PdfComment[] = draftComments.map((d) => ({
      id: d.id,
      note: d.message,
      anchorJson: d.anchor,
    }));
    return [...initialComments, ...drafts];
  }, [initialComments, draftComments]);

  async function handleApprove() {
    setSubmitting(true);
    const result = await approveSyllabus(id, approveNote.trim() || undefined);
    setSubmitting(false);
    if (result.ok) {
      toast.success("Syllabus approved");
      setApproveOpen(false);
      setApproveNote("");
      if (nextId) {
        navigatingRef.current = true;
        router.push(`/program-chair/review-queue/${nextId}`);
      } else {
        navigatingRef.current = true;
        router.push("/program-chair/review-queue");
      }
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
      navigatingRef.current = true;
      router.refresh();
    } else {
      toast.error(result.error ?? "Failed to send revision request");
    }
  }

  const statusNote = isPending
    ? draftComments.length
      ? `${draftComments.length} comment${draftComments.length > 1 ? "s" : ""} staged — send when done`
      : "Awaiting your decision"
    : status === "REVISION"
      ? "Awaiting instructor re-submission"
        : status === "APPROVED"
          ? "Approved — sent to the Print Queue"
          : "Read-only";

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
        onPdfRetry={() => setPdfRetryKey((k) => k + 1)}
        comments={viewerComments}
        commentEnabled={isPending}
        onCommentSubmit={handleStageComment}
        draftComments={draftComments}
        onRemoveDraft={removeDraft}
        footer={
          <div className="flex flex-col gap-2 border-t border-border bg-background px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted">
                <PencilIcon className="size-3.5 text-muted-foreground" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">
                  Review Status
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {statusNote}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {isPending ? (
                <>
                  <Button
                    variant="outline"
                    onClick={handleSendRevision}
                    disabled={submitting || !draftComments.length}
                    title={
                      !draftComments.length
                        ? "Add a comment to enable"
                        : undefined
                    }
                  >
                    <SendIcon data-icon="inline-start" />
                    Send Revision Request
                    {draftComments.length ? ` (${draftComments.length})` : ""}
                  </Button>
                  <Button
                    onClick={() => setApproveOpen(true)}
                    disabled={submitting}
                  >
                    <CheckCircle2Icon data-icon="inline-start" />
                    Approve
                  </Button>
                </>
              ) : (
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <LockIcon className="size-3.5" />
                  Not actionable in this state
                </span>
              )}
            </div>
          </div>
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
            <Label htmlFor="approve-note" className="text-xs font-medium">
              Note (optional)
            </Label>
            <Textarea
              id="approve-note"
              value={approveNote}
              onChange={(e) => setApproveNote(e.target.value)}
              placeholder="Approval notes for the record…"
              className="min-h-20 resize-none text-sm"
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setApproveOpen(false);
                setApproveNote("");
              }}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button onClick={handleApprove} disabled={submitting}>
              <CheckCircle2Icon data-icon="inline-start" />
              {submitting ? "Approving…" : "Approve"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
