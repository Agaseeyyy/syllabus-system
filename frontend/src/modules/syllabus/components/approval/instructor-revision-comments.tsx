"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2Icon, MessageSquareWarningIcon } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Card } from "@/shared/components/ui/card";

import {
  type ActivityLog,
  fetchComments,
  resolveComment,
} from "@/modules/syllabus/actions/approval.action";

function isResolved(log: ActivityLog, all: ActivityLog[]) {
  return all.some(
    (other) =>
      other.action === "REVISION_RESOLVED" && other.resolvedById === log.id,
  );
}

export function InstructorRevisionComments({ id }: { id: string }) {
  const router = useRouter();
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [resolving, setResolving] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchComments(id)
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
        No open revision comments. This syllabus is clear for resubmission.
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
      const data = await fetchComments(id);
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
              <MessageSquareWarningIcon className="size-4 text-chart-3" />
            </div>
            <p className="text-sm text-foreground">{comment.note}</p>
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
          </Card>
        </li>
      ))}
    </ul>
  );
}
