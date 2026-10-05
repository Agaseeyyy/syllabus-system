"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import {
  resolveAssignmentRequest,
  type AssignmentRequestResolution,
} from "@/modules/courses/actions/resolve-assignment-request.action";
import type { AssignmentRequest } from "@/modules/courses/types/assignment-request";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";

/** Short, human label for the placement a request targets. */
function placementLabel(request: AssignmentRequest): string {
  const course = request.placement.course;
  const coursePart = course
    ? `${course.courseCode}${course.title ? ` (${course.title})` : ""}`
    : "a course";
  const curriculum = request.placement.curriculum?.name;
  return curriculum ? `${coursePart} · ${curriculum}` : coursePart;
}

function pendingRowText(request: AssignmentRequest): string {
  if (request.kind === "SELF_JOIN") {
    return `${request.requester.name} asked to join ${placementLabel(request)}`;
  }
  return `${request.requester.name} asked to add ${request.target.name} to ${placementLabel(
    request,
  )}`;
}

function mineRowText(request: AssignmentRequest): string {
  if (request.kind === "SELF_JOIN") {
    return `You asked to join ${placementLabel(request)}`;
  }
  return `You asked to add ${request.target.name} to ${placementLabel(request)}`;
}

/**
 * One resolve button. Approve/reject are first-wins on the backend, so a double
 * click is harmless; the row leaves the queue once the cache revalidates.
 */
function ResolveButton({
  requestId,
  action,
  label,
  variant,
}: {
  requestId: string;
  action: AssignmentRequestResolution;
  label: string;
  variant: "success" | "destructive" | "outline";
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const handleClick = () => {
    startTransition(async () => {
      const result = await resolveAssignmentRequest({ requestId, action });
      if (result.success) {
        toast.success(`Request ${label.toLowerCase()}ed.`);
        router.refresh();
      } else if ("errors" in result && result.errors) {
        toast.error(result.errors);
      } else {
        toast.error(`Failed to ${action} the request.`);
      }
    });
  };

  return (
    <Button
      type="button"
      size="sm"
      variant={variant}
      disabled={isPending}
      onClick={handleClick}
    >
      {isPending ? (
        <Loader2 className="size-3.5 animate-spin mr-1" />
      ) : action === "approve" ? (
        <Check className="size-3.5 mr-1" />
      ) : (
        <X className="size-3.5 mr-1" />
      )}
      <span className="text-xs font-semibold">{label}</span>
    </Button>
  );
}

type Props = {
  /** Requests awaiting the caller's decision (empty for a caller with none). */
  pending: AssignmentRequest[];
  /** The caller's own open requests, offered for cancellation. */
  mine: AssignmentRequest[];
};

/**
 * The assignment-request queue shown above the course grid. Always rendered so
 * the approval mechanism stays discoverable; with nothing to decide or cancel
 * it degrades to a one-line empty state. Refetch happens on window focus and
 * after each action (both handled by the parent's refresh); this component
 * holds no data of its own and never polls.
 */
export function AssignmentRequestsPanel({ pending, mine }: Props) {
  if (pending.length === 0 && mine.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Assignment requests</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs text-muted-foreground">
            No pending requests. Join requests on placements you teach, and
            invites awaiting a chair&rsquo;s decision, appear here.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Assignment requests</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-4">
        {pending.length > 0 && (
          <section className="flex flex-col gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Awaiting your decision ({pending.length})
            </p>
            <ul className="flex flex-col gap-2">
              {pending.map((request) => (
                <li
                  key={request.id}
                  className="flex items-center justify-between gap-3 rounded-lg border bg-background/60 px-3 py-2"
                >
                  <span className="min-w-0 text-xs text-foreground truncate">
                    {pendingRowText(request)}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <ResolveButton
                      requestId={request.id}
                      action="approve"
                      label="Approve"
                      variant="success"
                    />
                    <ResolveButton
                      requestId={request.id}
                      action="reject"
                      label="Reject"
                      variant="outline"
                    />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {mine.length > 0 && (
          <section className="flex flex-col gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Your open requests ({mine.length})
            </p>
            <ul className="flex flex-col gap-2">
              {mine.map((request) => (
                <li
                  key={request.id}
                  className="flex items-center justify-between gap-3 rounded-lg border bg-background/60 px-3 py-2"
                >
                  <span className="min-w-0 text-xs text-foreground truncate">
                    {mineRowText(request)}
                  </span>
                  <span className="shrink-0">
                    <ResolveButton
                      requestId={request.id}
                      action="cancel"
                      label="Cancel"
                      variant="destructive"
                    />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        </div>
      </CardContent>
    </Card>
  );
}
