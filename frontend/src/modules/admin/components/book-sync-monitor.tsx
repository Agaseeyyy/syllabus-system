"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/shared/components/ui/alert-dialog";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { CardTitle } from "@/shared/components/ui/card";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Label } from "@/shared/components/ui/label";
import { Progress } from "@/shared/components/ui/progress";
import { Status, StatusIndicator, StatusLabel } from "@/shared/components/ui/status";
import { RefreshCwIcon, TimerIcon } from "lucide-react";
import { toast } from "sonner";

import { DashboardCard } from "@/shared/components/cards/dashboard-card";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import type { ColumnDef } from "@tanstack/react-table";

import { getSyncMonitor, type SyncMonitorSnapshot } from "@/modules/admin/actions/get-sync-monitor.action";
import { triggerBookSync } from "@/modules/admin/actions/trigger-book-sync.action";
import type { SyncJobWithDuration } from "@/modules/admin/data/get-book-sync-jobs";
import { relativeTime } from "@/shared/utils/relative-time";

const SOURCE_LABELS: Record<string, string> = {
  OPEN_ALEX: "OpenAlex",
  OAPEN: "OAPEN",
  CSPC_LIBRARY: "CSPC Library (Koha)",
};

function formatDuration(ms: number | null): string {
  if (ms === null) return "";
  const totalSec = Math.round(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

function jobStatusVariant(status: string): "info" | "success" | "error" | "default" {
  if (status === "RUNNING") return "info";
  if (status === "FAILED" || status === "ERROR") return "error";
  if (status === "SUCCESS" || status === "COMPLETED") return "success";
  return "default";
}

const columns: ColumnDef<SyncJobWithDuration>[] = [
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
          {relativeTime(row.original.startedAt)}
        </span>
      </div>
    ),
  },
];

export function BookSyncMonitor({
  initialSnapshot,
  error,
}: {
  initialSnapshot: SyncMonitorSnapshot | null;
  error?: string;
}) {
  const [snapshot, setSnapshot] = useState<SyncMonitorSnapshot | null>(initialSnapshot);
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [isTriggering, setIsTriggering] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const isRunning =
    snapshot?.overview.stats.manualRunInFlight ||
    Boolean(snapshot?.overview.runningJob);

  const refresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const result = await getSyncMonitor(1, 10);
      if (result.ok) {
        setSnapshot(result.snapshot);
      }
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!isRunning) {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
      return;
    }

    if (!pollRef.current) {
      pollRef.current = setInterval(() => void refresh(), 5000);
    }
    return () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [isRunning, refresh]);

  function toggleSource(source: string) {
    setSelectedSources((prev) =>
      prev.includes(source) ? prev.filter((s) => s !== source) : [...prev, source]
    );
  }

  async function handleTrigger() {
    setIsTriggering(true);
    try {
      const result = await triggerBookSync({
        sourceTypes: selectedSources,
        skipEnrichment: false,
      });
      if (result.ok) {
        toast.success("Sync started. Monitoring progress...");
        await refresh();
      } else {
        toast.error(result.error);
      }
    } finally {
      setIsTriggering(false);
    }
  }

  if (error || !snapshot) {
    return <p className="p-4 text-sm text-muted-foreground">{error ?? "No data available."}</p>;
  }

  const { stats, schedule, runningJob, lastCompletedJob } = snapshot.overview;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardCard title="Books Stored">
          <span className="text-3xl font-semibold tracking-tight tabular-nums">
            {stats.totalBooks.toLocaleString()}
          </span>
        </DashboardCard>
        <DashboardCard title="Text Chunks">
          <span className="text-3xl font-semibold tracking-tight tabular-nums">
            {stats.totalChunks.toLocaleString()}
          </span>
        </DashboardCard>
        <DashboardCard title="Authors Indexed">
          <span className="text-3xl font-semibold tracking-tight tabular-nums">
            {stats.totalAuthors.toLocaleString()}
          </span>
        </DashboardCard>
        <DashboardCard
          title="Embedding Coverage"
          description={`${stats.booksWithEmbedding.toLocaleString()} of ${stats.totalBooks.toLocaleString()} books`}
        >
          <div className="flex flex-col gap-2">
            <span className="text-3xl font-semibold tracking-tight tabular-nums">
              {stats.embeddingCoveragePct}%
            </span>
            <Progress value={stats.embeddingCoveragePct} className="h-2" />
          </div>
        </DashboardCard>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <DashboardCard
          title="Schedule"
          description={schedule.description}
          action={
            <Status variant={schedule.enabled ? "success" : "default"}>
              <StatusIndicator />
              <StatusLabel>{schedule.enabled ? "Enabled" : "Disabled"}</StatusLabel>
            </Status>
          }
        >
          <div className="flex flex-col gap-1.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Cron</span>
              <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{schedule.cron ?? "not scheduled"}</code>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Timezone</span>
              <span>{schedule.timezone}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="shrink-0 text-muted-foreground">Sources</span>
              <span className="truncate text-right text-xs">
                {schedule.sources.map((s) => SOURCE_LABELS[s] ?? s).join(", ")}
              </span>
            </div>
          </div>
        </DashboardCard>

        <DashboardCard title="Current State" description="Live sync status">
          <div className="flex flex-col gap-2 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Now</span>
              {runningJob ? (
                <Status variant="info">
                  <StatusIndicator />
                  <StatusLabel>RUNNING · {SOURCE_LABELS[runningJob.sourceType] ?? runningJob.sourceType}</StatusLabel>
                </Status>
              ) : (
                <Badge variant="secondary">Idle</Badge>
              )}
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Last completed</span>
              <span className="truncate text-right">
                {lastCompletedJob
                  ? `${SOURCE_LABELS[lastCompletedJob.sourceType] ?? lastCompletedJob.sourceType}, ${relativeTime(lastCompletedJob.finishedAt ?? lastCompletedJob.startedAt)}`
                  : "Never"}
              </span>
            </div>
          </div>
        </DashboardCard>

        <DashboardCard title="Manual Trigger" description="Run a sync for selected sources now">
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              {Object.entries(SOURCE_LABELS).map(([value, label]) => (
                <label key={value} htmlFor={`sync-source-${value}`} className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox
                    id={`sync-source-${value}`}
                    checked={selectedSources.includes(value)}
                    onCheckedChange={() => toggleSource(value)}
                    disabled={isRunning}
                  />
                  {label}
                </label>
              ))}
              <p className="text-xs text-muted-foreground">
                No selection runs the default sources.
              </p>
            </div>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button size="sm" disabled={isRunning || isTriggering}>
                  {isRunning ? "Sync in progress..." : "Start sync"}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Start book sync?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This fetches books from{" "}
                    {(selectedSources.length > 0
                      ? selectedSources
                      : schedule.sources
                    )
                      .map((s) => SOURCE_LABELS[s] ?? s)
                      .join(", ")}
                    , then enriches descriptions, search fields, and embeddings.
                    The run continues in the background and appears in the job history below.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => void handleTrigger()}>
                    Start sync
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </DashboardCard>
      </div>

      <DataTableCard
        headerContent={
          <div className="flex flex-row items-center justify-between gap-3 w-full">
            <CardTitle className="text-base font-semibold text-foreground">
              Job History
            </CardTitle>
            <Button variant="ghost" size="sm" onClick={() => void refresh()} disabled={isRefreshing}>
              <RefreshCwIcon className={isRefreshing ? "size-4 animate-spin" : "size-4"} />
              Refresh
            </Button>
          </div>
        }
      >
        <DataTable
          columns={columns}
          data={snapshot.jobs}
          emptyLabel="No sync jobs recorded yet."
          pageSize={10}
          paginationLabel={(s, e, t) => `Showing ${s}–${e} of ${t} jobs`}
        />
      </DataTableCard>
    </div>
  );
}
