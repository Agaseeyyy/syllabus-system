"use client";

import type { ReactNode } from "react";
import { CheckCircle2Icon, LockIcon, PencilIcon, SendIcon } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";

type ReviewWorkspaceFooterProps = {
  /** Read-only highlight coverage; rendered under the Review Status note. */
  highlights?: ReactNode;
  status: string;
  isPending: boolean;
  draftCommentCount: number;
  submitting: boolean;
  onSendRevision: () => void;
  onApprove: () => void;
};

function statusNote(
  status: string,
  isPending: boolean,
  draftCommentCount: number,
) {
  if (!isPending) {
    if (status === "REVISION") return "Waiting for instructor re-submission.";
    if (status === "APPROVED") return "Approved and moved to the print queue.";
    return "Read-only view.";
  }
  return draftCommentCount
    ? `${draftCommentCount} comment${draftCommentCount > 1 ? "s" : ""} staged. Send revision request when ready.`
    : "Waiting for your review decision.";
}

export function ReviewWorkspaceFooter({
  highlights,
  status,
  isPending,
  draftCommentCount,
  submitting,
  onSendRevision,
  onApprove,
}: ReviewWorkspaceFooterProps) {
  const note = statusNote(status, isPending, draftCommentCount);

  return (
    <div className="flex flex-col gap-2 border-t border-border bg-background px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      <div className="flex min-w-0 items-center gap-2">
        <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted">
          <PencilIcon className="size-3.5 text-muted-foreground" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">Review Status</p>
          <p className="truncate text-xs text-muted-foreground">{note}</p>
          {highlights ? <div className="mt-1 empty:hidden">{highlights}</div> : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {isPending ? (
          <>
            {!draftCommentCount && !submitting ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span tabIndex={0} className="inline-flex cursor-not-allowed">
                    <Button
                      variant="outline"
                      disabled
                      className="pointer-events-none"
                    >
                      <SendIcon data-icon="inline-start" />
                      Send Revision Request
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={6}>
                  Add at least one comment to send a revision request.
                </TooltipContent>
              </Tooltip>
            ) : (
              <Button
                variant="outline"
                onClick={onSendRevision}
                disabled={submitting}
              >
                <SendIcon data-icon="inline-start" />
                Send Revision Request
                {draftCommentCount ? ` (${draftCommentCount})` : ""}
              </Button>
            )}
            <Button onClick={onApprove} disabled={submitting}>
              <CheckCircle2Icon data-icon="inline-start" />
              Approve Syllabus
            </Button>
          </>
        ) : (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <LockIcon className="size-3.5" />
            This syllabus cannot be changed in this status.
          </span>
        )}
      </div>
    </div>
  );
}
