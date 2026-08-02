"use client";

import { useState } from "react";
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

import {
  type RevisionNote,
  approveSyllabus,
  requestRevision,
  submitSyllabus,
} from "@/modules/syllabus/actions/approval.action";

export function SyllabusReviewPanel({
  id,
  status,
}: {
  id: string;
  status: string;
}) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [notes, setNotes] = useState<RevisionNote[]>([]);
  const [sectionPath, setSectionPath] = useState("");
  const [message, setMessage] = useState("");

  const isEditable = status === "DRAFT" || status === "REVISION";
  const isPending = status === "PENDING";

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

  function addNote() {
    if (!sectionPath.trim() || !message.trim()) return;
    setNotes((prev) => [
      ...prev,
      { sectionPath: sectionPath.trim(), message: message.trim() },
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

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex size-9 items-center justify-center rounded-full bg-muted">
          <PencilIcon className="text-chart-3" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">Review Status</p>
          <p className="truncate text-sm text-muted-foreground">
            {isPending
              ? "Awaiting your decision"
              : isEditable
                ? "Edits allowed — submit when ready"
                : "Reviewed"}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {isEditable ? (
          <Button variant="outline" onClick={handleSubmit} disabled={submitting}>
            Submit for Review
          </Button>
        ) : null}
        <Button
          variant="outline"
          onClick={() => setDialogOpen(true)}
          disabled={submitting || !isPending}
        >
          <PencilIcon data-icon="inline-start" />
          Request Changes
        </Button>
        <Separator
          orientation="vertical"
          className="hidden data-[orientation=vertical]:h-8 lg:block"
        />
        <Button onClick={handleApprove} disabled={submitting || !isPending}>
          <CheckCircle2Icon data-icon="inline-start" />
          Approve Syllabus
        </Button>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Request Revision</DialogTitle>
            <DialogDescription>
              Add per-section comments. Each comment becomes an open item the
              instructor must resolve before resubmitting.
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
              <Button type="button" size="touch" variant="secondary" onClick={addNote}>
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
                      size="touch"
                      variant="ghost"
                      className="size-11 text-muted-foreground hover:text-foreground"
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
    </div>
  );
}
