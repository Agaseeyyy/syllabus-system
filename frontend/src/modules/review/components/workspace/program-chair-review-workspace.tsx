"use client";

import { useMemo, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CheckCircle2Icon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
  XIcon,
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
import { Separator } from "@/shared/components/ui/separator";
import { Textarea } from "@/shared/components/ui/textarea";
import { Input } from "@/shared/components/ui/input";

import { WorkspaceLayout } from "@/modules/review/components/workspace/workspace-layout";
import { getEditableSections } from "@/modules/syllabus/utils/syllabus-sections";
import {
  type ActivityLog,
  type CommentAnchor,
  type RevisionNote,
  approveSyllabus,
  fetchComments,
  requestRevision,
  submitSyllabus,
} from "@/modules/syllabus/actions/approval.action";
import type { SyllabusDraft } from "@/modules/syllabus/types/syllabus";

function openSectionPathsFrom(logs: ActivityLog[]): Set<string> {
  const resolvedIds = logs
    .filter((log) => log.action === "REVISION_RESOLVED")
    .map((log) => log.resolvedById)
    .filter((id): id is string => Boolean(id));
  return new Set(
    logs
      .filter(
        (log) =>
          log.action === "REVISION_REQUESTED" && !resolvedIds.includes(log.id),
      )
      .map((log) => log.sectionPath)
      .filter((path): path is string => Boolean(path)),
  );
}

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
  const [dialogOpen, setDialogOpen] = useState(false);
  const [notes, setNotes] = useState<RevisionNote[]>([]);
  const [sectionPath, setSectionPath] = useState("");
  const [message, setMessage] = useState("");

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

  const openSectionPaths = useMemo(
    () => openSectionPathsFrom(comments),
    [comments],
  );
  const sections = useMemo(
    () => getEditableSections(syllabi.template.structure),
    [syllabi.template.structure],
  );

  async function ensureComments() {
    if (comments.length) return;
    setComments(await fetchComments(id));
  }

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

  function addNote(path: string, text: string) {
    if (!path.trim() || !text.trim()) return;
    setNotes((prev) => [
      ...prev,
      { sectionPath: path.trim(), message: text.trim() },
    ]);
    setSectionPath("");
    setMessage("");
  }

  function removeNote(index: number) {
    setNotes((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleRequestRevision() {
    if (!notes.length) return;
    setSubmitting(true);
    const result = await requestRevision(id, notes);
    setSubmitting(false);
    if (result.ok) {
      setDialogOpen(false);
      setNotes([]);
      toast.success("Revision requested");
      router.refresh();
    } else {
      toast.error(result.error ?? "Request failed");
    }
  }

  function openWithSection(path: string) {
    void ensureComments();
    setSectionPath(path);
    setMessage("");
    setDialogOpen(true);
  }

  async function handleCommentSubmit(anchor: CommentAnchor, message: string) {
    if (!message.trim()) return;
    setSubmitting(true);
    const result = await requestRevision(id, [
      {
        sectionPath: anchor.sectionPath ?? "",
        message: message.trim(),
        anchorJson: anchor,
      },
    ]);
    setSubmitting(false);
    if (result.ok) {
      toast.success("Comment added");
      const updated = await fetchComments(id);
      setComments(updated);
      router.refresh();
    } else {
      toast.error(result.error ?? "Failed to add comment");
    }
  }

  return (
    <>
      <WorkspaceLayout
        role="program-chair"
        id={id}
        status={status}
        syllabi={syllabi}
        pdfBuffer={pdfBuffer}
        pdfError={pdfError}
        pdfLoading={pdfLoading}
        hasPreview={!!previewUrl}
        sections={sections}
        openSectionPaths={openSectionPaths}
        onComment={openWithSection}
        comments={comments}
        commentEnabled={isPending}
        onCommentSubmit={handleCommentSubmit}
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
                    ? "Awaiting your decision"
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
                variant="outline"
                size="sm"
                onClick={() => {
                  void ensureComments();
                  setSectionPath("");
                  setMessage("");
                  setDialogOpen(true);
                }}
                disabled={submitting || !isPending}
                className="text-xs"
              >
                <PencilIcon data-icon="inline-start" className="size-3" />
                Request Changes
              </Button>
              <Button size="sm" onClick={handleApprove} disabled={submitting || !isPending} className="text-xs">
                <CheckCircle2Icon data-icon="inline-start" className="size-3" />
                Approve
              </Button>
            </div>
          </div>
        }
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Request Revision</DialogTitle>
            <DialogDescription>
              Add per-section comments. Each becomes an open item the instructor
              must resolve before resubmitting.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-[1fr_2fr_auto] gap-2">
              <Input
                placeholder="sectionPath (e.g. grading_system)"
                value={sectionPath}
                onChange={(e) => setSectionPath(e.target.value)}
              />
              <Textarea
                placeholder="Explain the required change"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="min-h-0"
                rows={1}
              />
              <Button
                type="button"
                size="icon"
                variant="secondary"
                onClick={() => addNote(sectionPath, message)}
              >
                <PlusIcon />
              </Button>
            </div>

            {notes.length ? (
              <ul className="flex flex-col gap-2">
                {notes.map((note, index) => (
                  <li
                    key={`${note.sectionPath}-${index}`}
                    className="flex items-start gap-2 rounded-md border border-border bg-card p-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-foreground">
                        {note.sectionPath}
                      </p>
                      <p className="text-sm text-muted-foreground">{note.message}</p>
                    </div>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="text-muted-foreground hover:text-foreground"
                      onClick={() => removeNote(index)}
                      aria-label="Remove comment"
                    >
                      <Trash2Icon />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No comments added yet.
              </p>
            )}
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setDialogOpen(false)}>
              <XIcon data-icon="inline-start" />
              Cancel
            </Button>
            <Button
              onClick={handleRequestRevision}
              disabled={!notes.length || submitting}
            >
              Send Revision Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
