"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { getSyncMonitor, type SyncMonitorSnapshot } from "@/modules/admin/actions/get-sync-monitor.action";
import { triggerBookSync } from "@/modules/admin/actions/trigger-book-sync.action";
import { cancelBookSyncJob } from "@/modules/admin/actions/cancel-book-sync-job.action";
import { updateBookSyncSchedule } from "@/modules/admin/actions/update-book-sync-schedule.action";
import { getSyncLogs, type SyncLogLine } from "@/modules/admin/actions/get-sync-logs.action";

import {
  BACKFILL_PHASES,
  parseCron,
  toCron,
  type ScheduleFrequency,
} from "./book-sync-model";

// Owns every piece of the book sync monitor's client state, its polling and
// log-streaming side effects, and the handlers that call the sync server
// actions. The composition root and the presentational sub-components render
// from the returned controller, keeping this the single place that knows how
// the monitor talks to the backend.
export function useBookSyncMonitor(initialSnapshot: SyncMonitorSnapshot | null) {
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
  // Default to sync-related lines only. "All logs" previously defaulted on,
  // flooding the view with unrelated email-outbox and rechunk noise and hiding
  // the page progress / fallback / failure lines that explain a run.
  const [showAllLogs, setShowAllLogs] = useState(false);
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

  return {
    snapshot,
    selectedSources,
    toggleSource,
    fullScan,
    setFullScan,
    isTriggering,
    selectedPhases,
    togglePhase,
    setSelectedPhases,
    isBackfilling,
    isRefreshing,
    frequency,
    setFrequency,
    timeValue,
    setTimeValue,
    weekdayValue,
    setWeekdayValue,
    monthDayValue,
    setMonthDayValue,
    customCron,
    setCustomCron,
    cronValue,
    enabledValue,
    setEnabledValue,
    startPageValue,
    setStartPageValue,
    isSavingSchedule,
    isCancelling,
    logs,
    logQuery,
    setLogQuery,
    showAllLogs,
    setShowAllLogs,
    logsOpen,
    setLogsOpen,
    logBoxRef,
    errorCount,
    refreshLogs,
    refresh,
    isRunning,
    handleSaveSchedule,
    handleCancelJob,
    handleTrigger,
    handleBackfill,
  };
}

export type BookSyncController = ReturnType<typeof useBookSyncMonitor>;
