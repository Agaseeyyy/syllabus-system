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
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/components/ui/collapsible";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Progress } from "@/shared/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Status, StatusIndicator, StatusLabel } from "@/shared/components/ui/status";
import { Switch } from "@/shared/components/ui/switch";
import { RefreshCwIcon, TimerIcon, ChevronDownIcon } from "lucide-react";
import { toast } from "sonner";

import { DashboardCard } from "@/shared/components/cards/dashboard-card";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import type { ColumnDef } from "@tanstack/react-table";

import { getSyncMonitor, type SyncMonitorSnapshot } from "@/modules/admin/actions/get-sync-monitor.action";
import { triggerBookSync } from "@/modules/admin/actions/trigger-book-sync.action";
import { updateBookSyncSchedule } from "@/modules/admin/actions/update-book-sync-schedule.action";
import { getSyncLogs, type SyncLogLine } from "@/modules/admin/actions/get-sync-logs.action";
import type { SyncJobWithDuration } from "@/modules/admin/data/get-book-sync-jobs";
import { relativeTime } from "@/shared/utils/relative-time";

const SOURCE_LABELS: Record<string, string> = {
  OPEN_ALEX: "OpenAlex",
  OAPEN: "OAPEN",
  CSPC_LIBRARY: "CSPC Library (Koha)",
};

const CRON_PRESETS = [
  { value: "0 3 * * *", label: "Nightly 03:00" },
  { value: "0 3 * * 1", label: "Weekly Mon 03:00" },
  { value: "0 */6 * * *", label: "Every 6 hours" },
  { value: "*/30 * * * *", label: "Every 30 minutes" },
];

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

function jobStatusVariant(status: string): "info" | "success" | "error" | "warning" | "default" {
  if (status === "RUNNING") return "info";
  if (status === "FAILED" || status === "ERROR") return "error";
  if (status === "SUCCESS" || status === "COMPLETED") return "success";
  if (status === "INTERRUPTED") return "warning";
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
  const [cronValue, setCronValue] = useState(initialSnapshot?.overview.schedule.cronExpression ?? "0 3 * * *");
  const [enabledValue, setEnabledValue] = useState(initialSnapshot?.overview.schedule.enabled ?? false);
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);
  const [logs, setLogs] = useState<SyncLogLine[]>([]);
  const [logQuery, setLogQuery] = useState("");
  const [showAllLogs, setShowAllLogs] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const logBoxRef = useRef<HTMLDivElement | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Keep streaming even when collapsed so logs accumulate while minimized.
  const refreshLogs = useCallback(async () => {
    const result = await getSyncLogs({ lines: 150, q: showAllLogs ? undefined : "sync" });
    if (result.ok) {
      setLogs(result.logs);
    }
  }, [showAllLogs]);

  useEffect(() => {
    void refreshLogs();
  }, [refreshLogs]);

  useEffect(() => {
    if (logs.length > 0 && logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
    }
  }, [logs]);

  useEffect(() => {
    if (!snapshot) return;
    setCronValue(snapshot.overview.schedule.cronExpression);
    setEnabledValue(snapshot.overview.schedule.enabled);
  }, [snapshot?.overview.schedule.cronExpression, snapshot?.overview.schedule.enabled]);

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
      pollRef.current = setInterval(() => {
        void refresh();
        void refreshLogs();
      }, 5000);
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

  async function handleSaveSchedule() {
    setIsSavingSchedule(true);
    try {
      const result = await updateBookSyncSchedule({
        enabled: enabledValue,
        cronExpression: cronValue,
      });
      if (result.ok) {
        toast.success(
          result.data.enabled
            ? `Schedule saved: ${result.data.cronExpression} (${result.data.timezone})`
            : "Schedule saved and disabled"
        );
        await refresh();
      } else {
        toast.error(result.error);
      }
    } finally {
      setIsSavingSchedule(false);
    }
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
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="sync-enabled" className="text-sm">
                Run automatically
              </Label>
              <Switch
                id="sync-enabled"
                checked={enabledValue}
                onCheckedChange={setEnabledValue}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sync-cron" className="text-sm">
                Cron expression
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id="sync-cron"
                  value={cronValue}
                  onChange={(e) => setCronValue(e.target.value)}
                  placeholder="0 3 * * *"
                  className="font-mono text-xs"
                />
                <Select value={CRON_PRESETS.some((p) => p.value === cronValue) ? cronValue : "custom"} onValueChange={setCronValue}>
                  <SelectTrigger size="sm" className="w-40 shrink-0">
                    <SelectValue placeholder="Presets" />
                  </SelectTrigger>
                  <SelectContent>
                    {CRON_PRESETS.map((p) => (
                      <SelectItem key={p.value} value={p.value}>
                        {p.label}
                      </SelectItem>
                    ))}
                    <SelectItem value="custom" disabled>
                      Custom
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <p className="text-xs text-muted-foreground">
                {schedule.timezone} · applies immediately, no restart needed
                {schedule.source === "db" ? " · saved in DB" : ""}
              </p>
            </div>
            <Button
              size="sm"
              onClick={() => void handleSaveSchedule()}
              disabled={
                isSavingSchedule ||
                (enabledValue === schedule.enabled && cronValue === schedule.cronExpression)
              }
            >
              {isSavingSchedule ? "Saving..." : "Save Schedule"}
            </Button>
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

      <Collapsible open={logsOpen} onOpenChange={setLogsOpen}>
        <DashboardCard
          title={
            <CollapsibleTrigger className="flex w-full items-center gap-2 text-left">
              <ChevronDownIcon
                className={`size-4 shrink-0 text-muted-foreground transition-transform ${logsOpen ? "" : "-rotate-90"}`}
              />
              Live Server Logs
              {isRunning && !logsOpen ? (
                <span className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
                  <span className="relative flex size-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-500 opacity-60" />
                    <span className="relative inline-flex size-2 rounded-full bg-blue-500" />
                  </span>
                  streaming
                </span>
              ) : null}
              {logs.some((l) => l.level === "error") ? (
                <Badge variant="destructive">
                  {logs.filter((l) => l.level === "error").length} error
                  {logs.filter((l) => l.level === "error").length === 1 ? "" : "s"}
                </Badge>
              ) : null}
            </CollapsibleTrigger>
          }
          description={isRunning ? "Streaming while sync runs" : "Recent sync-related server output"}
          cardClassName="h-auto"
          action={
            <div className="flex items-center gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                <Checkbox checked={showAllLogs} onCheckedChange={(v) => setShowAllLogs(v === true)} />
                All logs
              </label>
              <Button variant="ghost" size="sm" onClick={() => void refreshLogs()}>
                <RefreshCwIcon className="size-4" />
                Refresh
              </Button>
            </div>
          }
        >
          <CollapsibleContent>
            <div className="flex flex-col gap-2">
              <Input
                value={logQuery}
                onChange={(e) => setLogQuery(e.target.value)}
                placeholder="Filter log lines..."
                className="h-8 max-w-sm font-mono text-xs"
              />
              <div
                ref={logBoxRef}
                className="max-h-72 min-h-24 overflow-y-auto rounded-lg bg-[#0d1117] p-3 font-mono text-[11px] leading-relaxed text-[#c9d1d9]"
              >
                {(() => {
                  const visible = logQuery
                    ? logs.filter((l) => l.text.toLowerCase().includes(logQuery.toLowerCase()))
                    : logs;
                  if (visible.length === 0) {
                    return <p className="text-[#8b949e]">No matching log lines.</p>;
                  }
                  return visible.map((l, i) => (
                    <div key={`${l.ts}-${i}`} className="flex gap-2 whitespace-pre-wrap break-all">
                      <span className="shrink-0 text-[#8b949e]">
                        {new Date(l.ts).toLocaleTimeString("en-US", { hour12: false })}
                      </span>
                      <span
                        className={
                          l.level === "error"
                            ? "text-[#f85149]"
                            : l.level === "warn"
                              ? "text-[#d29922]"
                              : "text-[#c9d1d9]"
                        }
                      >
                        {l.text}
                      </span>
                    </div>
                  ));
                })()}
              </div>
              <p className="text-xs text-muted-foreground">
                Errors appear in red. Toggle "All logs" to see every server line, not just sync activity.
              </p>
            </div>
          </CollapsibleContent>
          {!logsOpen ? (
            <p className="text-sm text-muted-foreground">
              Collapsed — logs keep streaming in the background. Click the title to expand.
            </p>
          ) : null}
        </DashboardCard>
      </Collapsible>
    </div>
  );
}
