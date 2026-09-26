import type { ColumnDef } from "@tanstack/react-table";
import { Status, StatusIndicator, StatusLabel } from "@/shared/components/ui/status";
import { TimerIcon } from "lucide-react";
import { RelativeTime } from "@/shared/components/relative-time";
import type { SyncJobWithDuration } from "@/modules/admin/data/get-book-sync-jobs";
import {
  SOURCE_LABELS,
  formatDateTime,
  formatDuration,
  jobStatusVariant,
} from "./book-sync-model";

export const columns: ColumnDef<SyncJobWithDuration>[] = [
  {
    accessorKey: "sourceType",
    header: "Source",
    cell: ({ row }) => {
      const source = row.getValue<string>("sourceType");
      return (
        <span className="text-sm font-medium text-foreground">
          {SOURCE_LABELS[source] ?? source}
        </span>
      );
    },
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => (
      <Status variant={jobStatusVariant(row.original.status)}>
        <StatusIndicator />
        <StatusLabel>{row.original.status}</StatusLabel>
      </Status>
    ),
  },
  {
    id: "records",
    header: "Records",
    cell: ({ row }) => (
      <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
        +{row.original.recordsCreated} new · ~{row.original.recordsUpdated} upd ·{" "}
        {row.original.recordsFailed} fail
      </span>
    ),
  },
  {
    id: "duration",
    header: "Duration",
    cell: ({ row }) => (
      <span className="flex items-center gap-1 text-sm text-muted-foreground whitespace-nowrap">
        <TimerIcon className="size-3.5" />
        {formatDuration(row.original.durationMs)}
      </span>
    ),
  },
  {
    id: "error",
    header: "Error",
    cell: ({ row }) =>
      row.original.errorMessage ? (
        <span
          title={row.original.errorMessage}
          className="block max-w-60 truncate text-xs text-destructive"
        >
          {row.original.errorMessage}
        </span>
      ) : (
        <span className="text-xs text-muted-foreground">—</span>
      ),
  },
  {
    accessorKey: "startedAt",
    header: () => <span className="flex justify-end">Started</span>,
    cell: ({ row }) => (
      <div className="flex flex-col items-end">
        <span className="whitespace-nowrap text-sm text-muted-foreground">
          {formatDateTime(row.getValue("startedAt"))}
        </span>
        <span className="text-xs text-muted-foreground/70">
          <RelativeTime date={row.original.startedAt} />
        </span>
      </div>
    ),
  },
];
