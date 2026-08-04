"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2Icon, ExternalLinkIcon, MessageSquareWarningIcon } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Card } from "@/shared/components/ui/card";

import type { ActivityLog } from "@/shared/types/approval";
import { getComments } from "@/modules/syllabus/data/get-comments";
import { resolveComment } from "@/modules/syllabus/actions/resolve-comment.action";

function isResolved(log: ActivityLog, all: ActivityLog[]) {
  return all.some(
    (other) =>
      other.action === "REVISION_RESOLVED" && other.resolvedById === log.id,
  );
}

export function InstructorRevisionComments({
  id,
  onJumpToPage,
  status,
  canResolve = true,
}: {
  id: string;
  onJumpToPage?: (page: number) => void;
  status?: string;
  canResolve?: boolean;
}) {
  const router = useRouter();
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [resolving, setResolving] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getComments(id)
      .then((data) => {
        if (active) setLogs(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <p className="text-sm text-muted-foreground">Loading comments…</p>
    );
  }

  const open = logs.filter(
    (log) => log.action === "REVISION_REQUESTED" && !isResolved(log, logs),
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
      const data = await getComments(id);
      setLogs(data);
    } else {
      toast.error(result.error ?? "Unable to resolve comment");
    }
  }

  return (
    <ul className="flex flex-col gap-3">
      {open.map((comment) => (
        <li key={comment.id}>
          <Card className="flex flex-col gap-2 p-3">
            <div className="flex items-center justify-between gap-2">
              <Badge
                variant="outline"
                className="border-chart-3/30 bg-chart-3/10 text-chart-3"
              >
                {comment.sectionPath}
              </Badge>
              <div className="flex items-center gap-1">
                {comment.anchorJson?.pageNumber && onJumpToPage && (
                  <Button
                    variant="ghost"
                    size="touch"
                    className="size-11 text-muted-foreground hover:text-foreground"
                    onClick={() => onJumpToPage(comment.anchorJson!.pageNumber)}
                    title={`Go to page ${comment.anchorJson.pageNumber}`}
                  >
                    <ExternalLinkIcon className="size-3" />
                  </Button>
                )}
                <MessageSquareWarningIcon className="size-4 text-chart-3" />
              </div>
            </div>
            {comment.anchorJson?.selectedText && (
              <p className="line-clamp-2 border-l-2 border-chart-3/40 pl-2 text-xs italic text-muted-foreground">
                &ldquo;{comment.anchorJson.selectedText}&rdquo;
                {comment.anchorJson.pageNumber && (
                  <span className="ml-1 not-italic">
                    (p. {comment.anchorJson.pageNumber})
                  </span>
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
          </Card>
        </li>
      ))}
    </ul>
  );
}
