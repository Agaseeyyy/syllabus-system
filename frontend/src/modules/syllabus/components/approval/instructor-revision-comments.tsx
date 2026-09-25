"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2Icon, ExternalLinkIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/shared/components/ui/button";
import { Card, CardContent } from "@/shared/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/components/ui/avatar";

import type { ActivityLog } from "@/shared/types/approval";
import { resolveComment } from "@/modules/syllabus/actions/resolve-comment.action";

function isResolved(log: ActivityLog, all: ActivityLog[]) {
  return all.some((other) => other.action === "REVISION_RESOLVED" && other.resolvedById === log.id);
}

export function InstructorRevisionComments({
  id,
  initialComments,
  onJumpToPage,
  onJumpToComment,
  status,
  canResolve = true,
}: {
  id: string;
  initialComments: ActivityLog[];
  onJumpToPage?: (page: number) => void;
  onJumpToComment?: (commentId: string) => void;
  status?: string;
  canResolve?: boolean;
}) {
  const router = useRouter();
  const [resolving, setResolving] = useState<string | null>(null);

  const open = initialComments.filter(
    (log) => log.action === "REVISION_REQUESTED" && !isResolved(log, initialComments),
  );

  if (!open.length) {
    return (
      <p className="text-sm text-muted-foreground">
        {status === "APPROVED"
          ? "No open revision comments. This syllabus has been approved."
          : status === "PENDING"
            ? "No revision comments yet. Awaiting program chair review."
            : "No open revision comments. This syllabus is clear for resubmission."}
      </p>
    );
  }

  async function handleResolve(activityLogId: string) {
    setResolving(activityLogId);
    const result = await resolveComment(id, activityLogId);
    setResolving(null);
    if (result.ok) {
      toast.success("Comment resolved");
      router.refresh();
    } else {
      toast.error(result.error ?? "Unable to resolve comment");
    }
  }

  return (
    <ul className="flex flex-col gap-3">
      {open.map((comment) => (
        <li key={comment.id}>
          <Card size="sm">
            <CardContent>
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    {comment.actor?.image ? (
                      <Avatar size="sm">
                        <AvatarImage src={comment.actor.image} alt={comment.actor.name ?? ""} />
                        <AvatarFallback>{(comment.actor.name ?? "?").slice(0, 2)}</AvatarFallback>
                      </Avatar>
                    ) : null}
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-foreground">
                        {comment.actor?.name ?? "Reviewer"}
                      </p>
                    </div>
                  </div>
                  {comment.anchorJson?.pageNumber && (onJumpToComment || onJumpToPage) && (
                    <Button
                      variant="quiet"
                      size="touch"
                      className="size-11"
                      onClick={() =>
                        onJumpToComment
                          ? onJumpToComment(comment.id)
                          : onJumpToPage!(comment.anchorJson!.pageNumber)
                      }
                      title={
                        onJumpToComment
                          ? "Go to this comment in the document"
                          : `Go to page ${comment.anchorJson.pageNumber}`
                      }
                    >
                      <ExternalLinkIcon className="size-3" />
                    </Button>
                  )}
                </div>
                {comment.anchorJson?.selectedText && (
                  <p className="line-clamp-2 border-l-2 border-chart-3/40 pl-2 text-xs italic text-muted-foreground">
                    &ldquo;{comment.anchorJson.selectedText}&rdquo;
                    {comment.anchorJson.pageNumber && (
                      <span className="ml-1 not-italic">(p. {comment.anchorJson.pageNumber})</span>
                    )}
                  </p>
                )}
                <p className="text-sm text-foreground">{comment.note}</p>
                {canResolve && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="self-end"
                    onClick={() => handleResolve(comment.id)}
                    disabled={resolving === comment.id}
                  >
                    <CheckCircle2Icon data-icon="inline-start" />
                    Resolve
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </li>
      ))}
    </ul>
  );
}
