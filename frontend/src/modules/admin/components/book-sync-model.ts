// Pure, render-free building blocks for the book sync monitor: source/phase
// labels, the schedule frequency model, cron <-> form parsing, and display
// formatters. No React and no server-action imports so the columns and the
// presentational sub-components can share one source of truth.

// Display names for every book_sync_job kind, including kinds that are not
// user-selectable data sources (EMBEDDING_BACKFILL). Picker options must come
// from SELECTABLE_SOURCES, not from the keys of this map.
export const SOURCE_LABELS: Record<string, string> = {
  OPEN_ALEX: "OpenAlex",
  OAPEN: "OAPEN",
  CSPC_LIBRARY: "CSPC Library (Koha)",
  EMBEDDING_BACKFILL: "Embedding Backfill",
};

// Catalog sources a manual sync may target. Enrichment and backfill job kinds
// are recorded in sync history but cannot be requested as a source.
export const SELECTABLE_SOURCES = ["OPEN_ALEX", "OAPEN", "CSPC_LIBRARY"] as const;

export const BACKFILL_PHASES = [
  { value: "descriptions", label: "Descriptions" },
  { value: "upgrade", label: "Upgrade thin books" },
  { value: "rechunk", label: "Rechunk short content" },
  { value: "embeddings", label: "Book embeddings" },
  { value: "content", label: "Content chunks" },
];

export const WEEKDAYS = [
  { value: "1", label: "Monday" },
  { value: "2", label: "Tuesday" },
  { value: "3", label: "Wednesday" },
  { value: "4", label: "Thursday" },
  { value: "5", label: "Friday" },
  { value: "6", label: "Saturday" },
  { value: "0", label: "Sunday" },
];

export type ScheduleFrequency = "daily" | "weekly" | "monthly" | "custom";

export interface CronFormState {
  frequency: ScheduleFrequency;
  time: string;
  weekday: string;
  monthDay: string;
  custom: string;
}

export function parseCron(cron: string): CronFormState {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return { frequency: "custom", time: "03:00", weekday: "1", monthDay: "1", custom: cron };
  const [min, hour, dom, , dow] = parts;
  const time = `${hour.padStart(2, "0")}:${min.padStart(2, "0")}`;
  if (dow !== "*" && dom === "*") return { frequency: "weekly", time, weekday: dow, monthDay: "1", custom: cron };
  if (dom !== "*" && dow === "*") return { frequency: "monthly", time, weekday: "1", monthDay: dom, custom: cron };
  if (cron === "0 */6 * * *" || cron === "*/30 * * * *") return { frequency: "custom", time, weekday: "1", monthDay: "1", custom: cron };
  return { frequency: "daily", time, weekday: "1", monthDay: "1", custom: cron };
}

export function toCron(f: ScheduleFrequency, time: string, weekday: string, monthDay: string, custom: string): string {
  if (f === "custom") return custom.trim() || "0 3 * * *";
  const [h, m] = time.split(":").map(Number);
  const cronMin = String(m), cronHour = String(h);
  if (f === "daily") return `${cronMin} ${cronHour} * * *`;
  if (f === "weekly") return `${cronMin} ${cronHour} * * ${weekday}`;
  if (f === "monthly") return `${cronMin} ${cronHour} ${monthDay} * *`;
  return custom;
}

export function formatDuration(ms: number | null): string {
  if (ms === null) return "";
  const totalSec = Math.round(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function jobStatusVariant(status: string): "info" | "success" | "error" | "warning" | "default" {
  if (status === "RUNNING") return "info";
  if (status === "FAILED" || status === "ERROR") return "error";
  if (status === "SUCCESS" || status === "COMPLETED") return "success";
  if (status === "INTERRUPTED" || status === "CANCEL_REQUESTED" || status === "CANCELLED") return "warning";
  return "default";
}

// A log line as rendered by the monitor. Kept structurally identical to the
// server action's SyncLogLine so the view needs no mapping layer.
export type LogLine = { ts: string; level: "info" | "warn" | "error"; text: string };

// Which noisy, repetitive lines get folded into an expandable group. One line
// per rechunked book otherwise floods the 150-line window and hides the page
// progress, fallback and failure lines that actually explain a run.
export function logGroupOf(line: LogLine): "rechunk" | "ingest" | "other" {
  const t = line.text;
  // "Rechunk round:" is the aggregate summary emitted once per round; the two
  // older per-book forms are still matched so logs buffered before the change
  // stay grouped instead of flooding the viewer.
  if (
    t.startsWith("[bookSync] Rechunk round:") ||
    t.startsWith("[bookSync] Rechunked") ||
    t.startsWith("[bookSync] Kept existing") ||
    t.startsWith("[bookSync] Upgrade round:") ||
    t.startsWith("[bookSync] Upgraded ")
  ) return "rechunk";
  if (t.startsWith("[bookSync] Ingestion round:") || t.startsWith("[bookSync] Ingested")) return "ingest";
  return "other";
}

export type LogRow =
  | { kind: "line"; line: LogLine }
  | { kind: "group"; group: "rechunk" | "ingest"; lines: LogLine[]; firstTs: string; lastTs: string };

// Fold consecutive noisy lines into one collapsible row; everything else stays
// a plain line, in order. Pure and render-free so it can be unit-tested and
// shared with any future log view.
export function groupLogLines(logs: LogLine[]): LogRow[] {
  const rows: LogRow[] = [];
  let pending: LogRow | null = null;
  const flush = () => {
    if (pending) rows.push(pending);
    pending = null;
  };
  for (const line of logs) {
    const group = logGroupOf(line);
    if (group === "other") {
      flush();
      rows.push({ kind: "line", line });
      continue;
    }
    if (pending?.kind === "group" && pending.group === group) {
      pending.lines.push(line);
      pending.lastTs = line.ts;
    } else {
      flush();
      pending = { kind: "group", group, lines: [line], firstTs: line.ts, lastTs: line.ts };
    }
  }
  flush();
  return rows;
}

export const LOG_GROUP_LABELS: Record<"rechunk" | "ingest", string> = {
  rechunk: "Rechunk / chunk kept",
  ingest: "Content ingested",
};
