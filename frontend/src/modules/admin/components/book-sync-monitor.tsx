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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/shared/components/ui/sheet";
import { Status, StatusIndicator, StatusLabel } from "@/shared/components/ui/status";
import { Switch } from "@/shared/components/ui/switch";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shared/components/ui/tabs";
import {
  Activity,
  BookOpen,
  Calendar,
  CloudDownload,
  Copy,
  Cpu,
  Layers,
  Play,
  RefreshCwIcon,
  ScrollTextIcon,
  Square,
  TimerIcon,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/shared/utils/utils";

import { DashboardCard } from "@/shared/components/cards/dashboard-card";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/shared/components/ui/context-menu";
import type { ColumnDef } from "@tanstack/react-table";

import { getSyncMonitor, type SyncMonitorSnapshot } from "@/modules/admin/actions/get-sync-monitor.action";
import { triggerBookSync } from "@/modules/admin/actions/trigger-book-sync.action";
import { cancelBookSyncJob } from "@/modules/admin/actions/cancel-book-sync-job.action";
import { updateBookSyncSchedule } from "@/modules/admin/actions/update-book-sync-schedule.action";
import { getSyncLogs, type SyncLogLine } from "@/modules/admin/actions/get-sync-logs.action";
import type { SyncJobWithDuration } from "@/modules/admin/data/get-book-sync-jobs";
import { relativeTime } from "@/shared/utils/relative-time";

const SOURCE_LABELS: Record<string, string> = {
  OPEN_ALEX: "OpenAlex",
  OAPEN: "OAPEN",
  CSPC_LIBRARY: "CSPC Library (Koha)",
};

const BACKFILL_PHASES = [
  { value: "descriptions", label: "Descriptions" },
  { value: "upgrade", label: "Upgrade thin books" },
  { value: "rechunk", label: "Rechunk short content" },
  { value: "embeddings", label: "Book embeddings" },
  { value: "content", label: "Content chunks" },
];

const WEEKDAYS = [
  { value: "1", label: "Monday" },
  { value: "2", label: "Tuesday" },
  { value: "3", label: "Wednesday" },
  { value: "4", label: "Thursday" },
  { value: "5", label: "Friday" },
  { value: "6", label: "Saturday" },
  { value: "0", label: "Sunday" },
];
type ScheduleFrequency = "daily" | "weekly" | "monthly" | "custom";
function parseCron(cron: string): { frequency: ScheduleFrequency; time: string; weekday: string; monthDay: string; custom: string } {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return { frequency: "custom", time: "03:00", weekday: "1", monthDay: "1", custom: cron };
  const [min, hour, dom, , dow] = parts;
  const time = `${hour.padStart(2,"0")}:${min.padStart(2,"0")}`;
  if (dow !== "*" && dom === "*") return { frequency: "weekly", time, weekday: dow, monthDay: "1", custom: cron };
  if (dom !== "*" && dow === "*") return { frequency: "monthly", time, weekday: "1", monthDay: dom, custom: cron };
  if (cron === "0 */6 * * *" || cron === "*/30 * * * *") return { frequency: "custom", time, weekday: "1", monthDay: "1", custom: cron };
  return { frequency: "daily", time, weekday: "1", monthDay: "1", custom: cron };
}
function toCron(f: ScheduleFrequency, time: string, weekday: string, monthDay: string, custom: string): string {
  if (f === "custom") return custom.trim() || "0 3 * * *";
  const [h,m]=time.split(":").map(Number);
  const cronMin=String(m), cronHour=String(h);
  if (f==="daily") return `${cronMin} ${cronHour} * * *`;
  if (f==="weekly") return `${cronMin} ${cronHour} * * ${weekday}`;
  if (f==="monthly") return `${cronMin} ${cronHour} ${monthDay} * *`;
  return custom;
}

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
  if (status === "INTERRUPTED" || status === "CANCEL_REQUESTED" || status === "CANCELLED") return "warning";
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
  const [fullScan, setFullScan] = useState(false);
  const [isTriggering, setIsTriggering] = useState(false);
  const [selectedPhases, setSelectedPhases] = useState<string[]>(
    BACKFILL_PHASES.map((p) => p.value)
  );
  const [isBackfilling, setIsBackfilling] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const _initial = parseCron(initialSnapshot?.overview.schedule.cronExpression ?? "0 3 * * *");
  const [frequency, setFrequency] = useState<ScheduleFrequency>(_initial.frequency);
  const [timeValue, setTimeValue] = useState(_initial.time);
  const [weekdayValue, setWeekdayValue] = useState(_initial.weekday);
  const [monthDayValue, setMonthDayValue] = useState(_initial.monthDay);
  const [customCron, setCustomCron] = useState(_initial.custom);
  const cronValue = frequency === "custom" ? customCron : toCron(frequency, timeValue, weekdayValue, monthDayValue, customCron);
  const [enabledValue, setEnabledValue] = useState(initialSnapshot?.overview.schedule.enabled ?? false);
  // Manual Koha scans start here; defaults to the nightly sweep cursor so a
  // manual run continues where the last scheduled pass left off.
  const [startPageValue, setStartPageValue] = useState(
    String(initialSnapshot?.overview.schedule.kohaSweepPage ?? 1)
  );
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [logs, setLogs] = useState<SyncLogLine[]>([]);
  const [logQuery, setLogQuery] = useState("");
  const [showAllLogs, setShowAllLogs] = useState(true);
  const [logsOpen, setLogsOpen] = useState(false);
  const logBoxRef = useRef<HTMLDivElement | null>(null);
    const errorCount = (logs || []).filter((l) => l.level === "error").length;
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Keep streaming even when collapsed so logs accumulate while minimized.
  const refreshLogs = useCallback(async () => {
    const result = await getSyncLogs({ lines: 150, q: showAllLogs ? undefined : "sync" });
    if (result.ok) {
      setLogs(result.logs || []);
    }
  }, [showAllLogs]);

  useEffect(() => {
    if (logsOpen) void refreshLogs();
  }, [refreshLogs, logsOpen]);

  useEffect(() => {
    if (logs.length > 0 && logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
    }
  }, [logs]);

  const cronExpression = snapshot?.overview.schedule.cronExpression;
  const scheduleEnabled = snapshot?.overview.schedule.enabled;

  useEffect(() => {
    if (!cronExpression) return;
    const parsed = parseCron(cronExpression);
    setFrequency(parsed.frequency);
    setTimeValue(parsed.time);
    setWeekdayValue(parsed.weekday);
    setMonthDayValue(parsed.monthDay);
    setCustomCron(parsed.custom);
    setEnabledValue(scheduleEnabled ?? false);
    // startPageValue is intentionally not re-synced: it's a per-run manual
    // input, and the nightly cursor advances while the page is open.
  }, [cronExpression, scheduleEnabled]);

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
    // Always poll - 30s when running, 60s when idle so Job History + View logs stay fresh without manual Refresh
    const intervalMs = isRunning ? 30000 : 60000;
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    pollRef.current = setInterval(() => {
      void refresh();
      if (logsOpen) void refreshLogs();
    }, intervalMs);
    return () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [isRunning, logsOpen, refresh, refreshLogs]);

  function toggleSource(source: string) {
    setSelectedSources((prev) =>
      prev.includes(source) ? prev.filter((s) => s !== source) : [...prev, source]
    );
  }

  function togglePhase(phase: string) {
    setSelectedPhases((prev) =>
      prev.includes(phase) ? prev.filter((p) => p !== phase) : [...prev, phase]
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
            : "Schedule saved and disabled."
        );
        await refresh();
      } else {
        toast.error(result.error);
      }
    } finally {
      setIsSavingSchedule(false);
    }
  }

  async function handleCancelJob(jobId: string) {
    setIsCancelling(true);
    try {
      const result = await cancelBookSyncJob(jobId);
      if (!result.ok) {
        toast.error(result.error);
      } else if (result.cancelled) {
        toast.success("Stop requested. The scan will stop at the next page boundary.");
      } else {
        toast.info(result.reason ?? "Job finished before the cancel landed.");
      }
      await refresh();
    } finally {
      setIsCancelling(false);
    }
  }

  async function handleTrigger() {
    setIsTriggering(true);
    try {
      const result = await triggerBookSync({
        sourceTypes: selectedSources,
        skipEnrichment: false,
        fullSync: fullScan,
        kohaStartPage: Number(startPageValue) || 1,
      });
      if (result.ok) {
        toast.success("Sync started. Monitoring progress…");
        await refresh();
      } else {
        toast.error(result.error);
      }
    } finally {
      setIsTriggering(false);
    }
  }

  async function handleBackfill() {
    setIsBackfilling(true);
    try {
      const result = await triggerBookSync({
        sourceTypes: selectedSources,
        phases: selectedPhases,
      });
      if (result.ok) {
        toast.success("Backfill started. Monitoring progress…");
        await refresh();
      } else {
        toast.error(result.error);
      }
    } finally {
      setIsBackfilling(false);
    }
  }

  if (error || !snapshot) {
    return <p className="p-4 text-sm text-muted-foreground">{error ?? "No sync monitor data available."}</p>;
  }

  const { stats, schedule, runningJob, lastCompletedJob } = snapshot.overview;

  return (
    <div className="flex flex-col gap-5">
      {/* Overview Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <DashboardCard
          title="Books Stored"
          description="Total indexed repository items"
          action={<BookOpen className="size-4 text-muted-foreground" />}
        >
          <span className="text-3xl font-semibold tracking-tight tabular-nums">
            {stats.totalBooks.toLocaleString()}
          </span>
        </DashboardCard>

        <DashboardCard
          title="Text Chunks"
          description="Searchable content segments"
          action={<Layers className="size-4 text-muted-foreground" />}
        >
          <span className="text-3xl font-semibold tracking-tight tabular-nums">
            {stats.totalChunks.toLocaleString()}
          </span>
        </DashboardCard>

        <DashboardCard
          title="Authors Indexed"
          description="Unique book contributors"
          action={<Users className="size-4 text-muted-foreground" />}
        >
          <span className="text-3xl font-semibold tracking-tight tabular-nums">
            {stats.totalAuthors.toLocaleString()}
          </span>
        </DashboardCard>

        <DashboardCard
          title="Embedding Coverage"
          description={`${stats.booksWithEmbedding.toLocaleString()} of ${stats.totalBooks.toLocaleString()} books`}
          action={<Cpu className="size-4 text-muted-foreground" />}
        >
          <div className="flex flex-col gap-2">
            <span className="text-3xl font-semibold tracking-tight tabular-nums">
              {stats.embeddingCoveragePct}%
            </span>
            <Progress value={stats.embeddingCoveragePct} className="h-2" />
          </div>
        </DashboardCard>
      </div>

      {/* Main Operations Grid: Left (Status + Schedule) & Right (Manual Operations) */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {/* Left Column: Status & Schedule */}
        <div className="flex flex-col gap-5 lg:col-span-5">
          {/* Status Card */}
          <DashboardCard
            size="sm"
            title="Sync Engine Status"
            description="Real-time worker and system status"
            action={
              runningJob ? (
                <Status variant={runningJob.status === "CANCEL_REQUESTED" ? "warning" : "info"}>
                  <StatusIndicator />
                  <StatusLabel>{runningJob.status === "CANCEL_REQUESTED" ? "STOPPING" : "RUNNING"}</StatusLabel>
                </Status>
              ) : isRunning ? (
                <Status variant="info">
                  <StatusIndicator />
                  <StatusLabel>ENRICHING</StatusLabel>
                </Status>
              ) : (
                <Status variant="default">
                  <StatusIndicator />
                  <StatusLabel>IDLE</StatusLabel>
                </Status>
              )
            }
          >
            <div className="flex flex-col gap-3.5">
              {runningJob ? (
                <div className="flex items-center justify-between gap-3 rounded-lg border border-primary/20 bg-primary/5 p-3">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-xs font-semibold text-foreground">
                      Active Job: {SOURCE_LABELS[runningJob.sourceType] ?? runningJob.sourceType}
                    </span>
                    <span className="text-xs text-muted-foreground truncate">
                      Started {relativeTime(runningJob.startedAt)}
                    </span>
                  </div>
                  {runningJob.sourceType === "CSPC_LIBRARY" && runningJob.status === "RUNNING" && (
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => void handleCancelJob(runningJob.id)}
                      disabled={isCancelling}
                      className="shrink-0 h-8"
                    >
                      <Square className="size-3 mr-1.5 fill-current" />
                      {isCancelling ? "Stopping…" : "Stop Job"}
                    </Button>
                  )}
                </div>
              ) : isRunning && snapshot?.overview.stats.manualRunPhase ? (
                <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground">
                  Enriching catalog records ·{" "}
                  <span className="font-semibold text-foreground">{snapshot.overview.stats.manualRunPhase}</span>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>Last completed run</span>
                  <span className="font-medium text-foreground text-right truncate">
                    {lastCompletedJob
                      ? `${SOURCE_LABELS[lastCompletedJob.sourceType] ?? lastCompletedJob.sourceType} · ${relativeTime(lastCompletedJob.finishedAt ?? lastCompletedJob.startedAt)}`
                      : "Never"}
                  </span>
                </div>
              )}

              <Sheet open={logsOpen} onOpenChange={setLogsOpen}>
                <SheetTrigger asChild>
                  <Button variant="outline" size="sm" className="w-full justify-center gap-2">
                    <ScrollTextIcon className="size-4" />
                    <span>View Server Logs</span>
                    {errorCount > 0 && (
                      <Badge variant="destructive" className="ml-1 px-1.5 py-0 text-[10px]">
                        {errorCount}
                      </Badge>
                    )}
                  </Button>
                </SheetTrigger>
                <SheetContent className="flex w-full flex-col gap-3 data-[side=right]:sm:max-w-2xl data-[side=right]:lg:max-w-4xl">
                  <SheetHeader>
                    <SheetTitle>Live Server Logs</SheetTitle>
                    <SheetDescription>
                      {isRunning
                        ? "Streaming live sync and server output — errors highlighted in red"
                        : "Recent sync-related server output — errors highlighted in red"}
                    </SheetDescription>
                  </SheetHeader>
                  <div className="flex items-center gap-2">
                    <Input
                      value={logQuery}
                      onChange={(e) => setLogQuery(e.target.value)}
                      placeholder="Filter log lines..."
                      className="h-8 font-mono text-xs"
                    />
                    <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                      <Checkbox checked={showAllLogs} onCheckedChange={(v) => setShowAllLogs(v === true)} />
                      All logs
                    </label>
                    <Button variant="ghost" size="icon" onClick={() => void refreshLogs()} aria-label="Refresh logs">
                      <RefreshCwIcon className="size-4" />
                    </Button>
                  </div>
                  <div
                    ref={logBoxRef}
                    className="min-h-0 flex-1 overflow-y-auto rounded-lg bg-[#0d1117] p-3 font-mono text-xs leading-relaxed text-[#c9d1d9]"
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
                    Toggle &quot;All logs&quot; to inspect un-filtered server lines.
                  </p>
                </SheetContent>
              </Sheet>
            </div>
          </DashboardCard>

          {/* Schedule Card */}
          <DashboardCard
            size="sm"
            title="Automated Schedule"
            description="Cron-based automated nightly sync"
            action={
              <div className="flex items-center gap-2">
                <Label htmlFor="sync-enabled" className="text-xs font-normal text-muted-foreground cursor-pointer">
                  {enabledValue ? "Enabled" : "Disabled"}
                </Label>
                <Switch
                  id="sync-enabled"
                  checked={enabledValue}
                  onCheckedChange={setEnabledValue}
                  aria-label="Run automatically"
                />
              </div>
            }
          >
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-col gap-2">
                  <Select value={frequency} onValueChange={(v) => setFrequency(v as ScheduleFrequency)}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Frequency" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="daily">Daily</SelectItem>
                      <SelectItem value="weekly">Weekly</SelectItem>
                      <SelectItem value="monthly">Monthly</SelectItem>
                      <SelectItem value="custom">Custom (cron)</SelectItem>
                    </SelectContent>
                  </Select>
                  {frequency === "daily" && (
                    <div className="flex items-center gap-2">
                      <Label className="text-xs text-muted-foreground shrink-0">Time</Label>
                      <Input
                        type="time"
                        value={timeValue}
                        onChange={(e) => setTimeValue(e.target.value)}
                        className="flex-1"
                      />
                      <span className="text-xs text-muted-foreground shrink-0">{schedule.timezone}</span>
                    </div>
                  )}
                  {frequency === "weekly" && (
                    <div className="flex items-center gap-2">
                      <Select value={weekdayValue} onValueChange={setWeekdayValue}>
                        <SelectTrigger className="flex-1">
                          <SelectValue placeholder="Day" />
                        </SelectTrigger>
                        <SelectContent>
                          {WEEKDAYS.map((d) => (
                            <SelectItem key={d.value} value={d.value}>
                              {d.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        type="time"
                        value={timeValue}
                        onChange={(e) => setTimeValue(e.target.value)}
                        className="flex-1"
                      />
                    </div>
                  )}
                  {frequency === "monthly" && (
                    <div className="flex items-center gap-2">
                      <Label className="text-xs text-muted-foreground shrink-0">Day</Label>
                      <Input
                        type="number"
                        min={1}
                        max={31}
                        value={monthDayValue}
                        onChange={(e) => setMonthDayValue(e.target.value)}
                        className="w-20"
                      />
                      <Input
                        type="time"
                        value={timeValue}
                        onChange={(e) => setTimeValue(e.target.value)}
                        className="flex-1"
                      />
                    </div>
                  )}
                  {frequency === "custom" && (
                    <div className="flex items-center gap-2">
                      <Input
                        value={customCron}
                        onChange={(e) => setCustomCron(e.target.value)}
                        placeholder="0 3 * * *"
                        className="font-mono text-xs flex-1"
                      />
                      <span className="text-xs text-muted-foreground shrink-0">cron</span>
                    </div>
                  )}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {frequency !== "custom" ? `Runs ${frequency} at ${timeValue} · ` : `Custom: `}
                  <span className="font-mono text-foreground font-medium">{cronValue}</span>
                  {` · ${schedule.timezone}`}
                </p>
              </div>
              <Button
                size="sm"
                onClick={() => void handleSaveSchedule()}
                disabled={
                  isSavingSchedule ||
                  (enabledValue === schedule.enabled && cronValue === schedule.cronExpression)
                }
                className="w-full"
              >
                {isSavingSchedule ? "Saving..." : "Save Schedule"}
              </Button>
            </div>
          </DashboardCard>
        </div>

        {/* Right Column: Manual Operations with Tabs */}
        <div className="lg:col-span-7">
          <DashboardCard
            size="sm"
            title="Manual Operations"
            description="Trigger targeted catalog ingestion or backfill data enrichment"
          >
            <Tabs defaultValue="sync" className="w-full">
              <TabsList className="grid w-full grid-cols-2 mb-4">
                <TabsTrigger value="sync" className="gap-1.5 text-xs">
                  <CloudDownload className="size-3.5" />
                  Catalog Ingestion
                </TabsTrigger>
                <TabsTrigger value="backfill" className="gap-1.5 text-xs">
                  <Cpu className="size-3.5" />
                  Data Enrichment
                </TabsTrigger>
              </TabsList>

              {/* Tab 1: Catalog Sync */}
              <TabsContent value="sync" className="flex flex-col gap-4 mt-0">
                <div className="flex flex-col gap-2">
                  <Label className="text-xs font-semibold text-foreground">Target Data Sources</Label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {Object.entries(SOURCE_LABELS).map(([value, label]) => {
                      const isChecked = selectedSources.includes(value);
                      return (
                        <label
                          key={value}
                          htmlFor={`sync-source-${value}`}
                          className={cn(
                            "flex cursor-pointer items-center gap-2.5 rounded-lg border p-2.5 text-xs transition-colors",
                            isChecked
                              ? "border-primary bg-primary/5 text-foreground font-medium"
                              : "border-border/60 hover:bg-muted/50 text-muted-foreground",
                            isRunning && "opacity-50 cursor-not-allowed"
                          )}
                        >
                          <Checkbox
                            id={`sync-source-${value}`}
                            checked={isChecked}
                            onCheckedChange={() => toggleSource(value)}
                            disabled={isRunning}
                          />
                          <span className="truncate">{label}</span>
                        </label>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {selectedSources.length === 0
                      ? "No source selected — will scan all default configured sources."
                      : `Selected: ${selectedSources.map((s) => SOURCE_LABELS[s] ?? s).join(", ")}`}
                  </p>
                </div>

                <div className="flex flex-col gap-3 rounded-lg border border-border/60 bg-muted/20 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="sync-full-scan" className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                      <Checkbox
                        id="sync-full-scan"
                        checked={fullScan}
                        onCheckedChange={(checked) => setFullScan(checked === true)}
                        disabled={isRunning}
                      />
                      Full Koha Catalog Sweep
                    </label>
                  </div>

                  <div className="flex items-center gap-3">
                    <Label htmlFor="koha-start-page" className="text-xs text-muted-foreground whitespace-nowrap">
                      Start from page:
                    </Label>
                    <Input
                      id="koha-start-page"
                      type="number"
                      min={1}
                      max={500}
                      value={startPageValue}
                      onChange={(e) => setStartPageValue(e.target.value)}
                      disabled={isRunning}
                      className="w-20 h-8 text-xs"
                    />
                    <span className="text-[11px] text-muted-foreground">
                      of ~450 · Nightly cursor: page {snapshot?.overview.schedule.kohaSweepPage ?? 1}
                    </span>
                  </div>
                </div>

                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button size="sm" disabled={isRunning || isTriggering} className="w-full gap-2">
                      <Play className="size-3.5 fill-current" />
                      {isRunning ? "Sync in progress..." : "Start Catalog Ingestion"}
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
                        {fullScan && (
                          <span className="mt-2 block font-medium text-foreground">
                            Full catalog scan reads the ~45,000-item Koha catalog page by page from
                            page {Number(startPageValue) || 1} — it can run for hours. Use Stop to end it
                            at any point.
                          </span>
                        )}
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
              </TabsContent>

              {/* Tab 2: Data Enrichment */}
              <TabsContent value="backfill" className="flex flex-col gap-4 mt-0">
                <div className="flex items-center justify-between">
                  <div className="flex flex-col gap-0.5">
                    <Label className="text-xs font-semibold text-foreground">Enrichment Phases</Label>
                    <p className="text-[11px] text-muted-foreground">
                      Re-run AI and text enrichment on stored records without re-fetching APIs.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setSelectedPhases(BACKFILL_PHASES.map((p) => p.value))}
                      className="text-primary hover:underline text-[11px]"
                      disabled={isRunning}
                    >
                      Select all
                    </button>
                    <span className="text-muted-foreground/50">·</span>
                    <button
                      type="button"
                      onClick={() => setSelectedPhases([])}
                      className="text-muted-foreground hover:text-foreground text-[11px]"
                      disabled={isRunning}
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {BACKFILL_PHASES.map((phase) => {
                    const isChecked = selectedPhases.includes(phase.value);
                    return (
                      <label
                        key={phase.value}
                        htmlFor={`backfill-phase-${phase.value}`}
                        className={cn(
                          "flex cursor-pointer items-center gap-2.5 rounded-lg border p-2.5 text-xs transition-colors",
                          isChecked
                            ? "border-primary bg-primary/5 text-foreground font-medium"
                            : "border-border/60 hover:bg-muted/50 text-muted-foreground",
                          isRunning && "opacity-50 cursor-not-allowed"
                        )}
                      >
                        <Checkbox
                          id={`backfill-phase-${phase.value}`}
                          checked={isChecked}
                          onCheckedChange={() => togglePhase(phase.value)}
                          disabled={isRunning}
                        />
                        <span>{phase.label}</span>
                      </label>
                    );
                  })}
                </div>

                <Button
                  size="sm"
                  variant="default"
                  onClick={() => void handleBackfill()}
                  disabled={isRunning || isBackfilling || selectedPhases.length === 0}
                  className="w-full gap-2"
                >
                  <Cpu className="size-3.5" />
                  {isRunning
                    ? "Sync in progress..."
                    : isBackfilling
                      ? "Starting..."
                      : `Run Selected Phases (${selectedPhases.length})`}
                </Button>
              </TabsContent>
            </Tabs>
          </DashboardCard>
        </div>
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
          onRowClick={() => setLogsOpen(true)}
          renderRowContextMenu={(row) => (
            <ContextMenuContent className="w-48">
              <ContextMenuItem onClick={() => setLogsOpen(true)}>
                <ScrollTextIcon className="size-3.5" />
                <span>View Sync Logs</span>
              </ContextMenuItem>
              <ContextMenuItem
                onClick={async () => {
                  await navigator.clipboard.writeText(row.original.sourceType);
                  toast.success("Source name copied!");
                }}
              >
                <Copy className="size-3.5" />
                <span>Copy Source</span>
              </ContextMenuItem>
              {row.original.errorMessage && (
                <>
                  <ContextMenuSeparator />
                  <ContextMenuItem
                    variant="destructive"
                    onClick={async () => {
                      await navigator.clipboard.writeText(row.original.errorMessage!);
                      toast.success("Error message copied!");
                    }}
                  >
                    <Copy className="size-3.5" />
                    <span>Copy Error Message</span>
                  </ContextMenuItem>
                </>
              )}
            </ContextMenuContent>
          )}
        />
      </DataTableCard>


    </div>
  );
}
