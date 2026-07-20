import {
  CheckCircle2Icon,
  CircleDotIcon,
  PencilIcon,
  SendIcon,
} from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";

import type { ActivityLog } from "@/modules/syllabus/actions/approval.action";

const ACTION_META: Record<
  string,
  { label: string; icon: typeof SendIcon; className: string }
> = {
  SUBMITTED: {
    label: "Submitted for review",
    icon: SendIcon,
    className: "bg-chart-1/15 text-chart-1",
  },
  APPROVED: {
    label: "Approved",
    icon: CheckCircle2Icon,
    className: "bg-chart-2/15 text-chart-2",
  },
  REVISION_REQUESTED: {
    label: "Revision requested",
    icon: PencilIcon,
    className: "bg-chart-3/15 text-chart-3",
  },
  REVISION_RESOLVED: {
    label: "Revision resolved",
    icon: CircleDotIcon,
    className: "bg-primary/15 text-primary",
  },
};

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ActivityTimeline({ logs }: { logs: ActivityLog[] }) {
  if (!logs.length) {
    return (
      <p className="px-1 py-4 text-sm text-muted-foreground">
        No activity recorded yet.
      </p>
    );
  }

  return (
    <ol className="flex flex-col gap-3 px-1 py-2">
      {logs.map((log) => {
        const meta = ACTION_META[log.action] ?? {
          label: log.action,
          icon: CircleDotIcon,
          className: "bg-muted text-muted-foreground",
        };
        const Icon = meta.icon;
        return (
          <li key={log.id} className="flex gap-3">
            <div
              className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full ${meta.className}`}
            >
              <Icon className="size-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-foreground">
                  {meta.label}
                </p>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {formatDate(log.createdAt)}
                </span>
              </div>
              {log.sectionPath ? (
                <Badge
                  variant="outline"
                  className="mt-1 border-border bg-card text-xs font-normal text-muted-foreground"
                >
                  {log.sectionPath}
                </Badge>
              ) : null}
              {log.note ? (
                <p className="mt-1 text-sm text-muted-foreground">{log.note}</p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
