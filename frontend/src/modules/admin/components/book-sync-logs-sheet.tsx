"use client";

import { useState } from "react";
import { ChevronRightIcon, RefreshCwIcon, ScrollTextIcon } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/components/ui/collapsible";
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
import type { BookSyncController } from "./use-book-sync-monitor";
import { groupLogLines, LOG_GROUP_LABELS, type LogLine } from "./book-sync-model";

function LogLineRow({ line }: { line: LogLine }) {
  return (
    <div className="flex gap-2 whitespace-pre-wrap break-all">
      <span className="shrink-0 text-console-muted">
        {new Date(line.ts).toLocaleTimeString("en-US", { hour12: false })}
      </span>
      <span
        className={
          line.level === "error"
            ? "text-console-error"
            : line.level === "warn"
              ? "text-console-warning"
              : "text-console-fg"
        }
      >
        {line.text}
      </span>
    </div>
  );
}

function LogGroupRow({ row }: { row: Extract<ReturnType<typeof groupLogLines>[number], { kind: "group" }> }) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <button type="button" className="flex w-full items-center gap-2 rounded px-1 py-0.5 text-left text-console-warning hover:bg-console-fg/5">
          <ChevronRightIcon className={`size-3 shrink-0 transition-transform ${open ? "rotate-90" : ""}`} />
          <span className="shrink-0 text-console-muted">
            {new Date(row.firstTs).toLocaleTimeString("en-US", { hour12: false })}
          </span>
          <span className="font-medium">
            {LOG_GROUP_LABELS[row.group]} — {row.lines.length} lines
          </span>
          <span className="text-console-muted">{open ? "hide" : "show"}</span>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="pl-5">
          {row.lines.map((line, i) => (
            <LogLineRow key={`${line.ts}-${i}`} line={line} />
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function BookSyncLogsSheet({ controller }: { controller: BookSyncController }) {
  const {
    logsOpen,
    setLogsOpen,
    isRunning,
    errorCount,
    logQuery,
    setLogQuery,
    showAllLogs,
    setShowAllLogs,
    refreshLogs,
    logs,
    logBoxRef,
  } = controller;

  const visible = logQuery
    ? logs.filter((l) => l.text.toLowerCase().includes(logQuery.toLowerCase()))
    : logs;
  const rows = groupLogLines(visible);

  return (
    <Sheet open={logsOpen} onOpenChange={setLogsOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm" className="w-full justify-center">
          <ScrollTextIcon className="size-4" />
          <span>View Server Logs</span>
          {errorCount > 0 && (
            <Badge variant="destructive" size="xs" className="ml-1">
              {errorCount}
            </Badge>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent className="flex w-full flex-col data-[side=right]:sm:max-w-2xl data-[side=right]:lg:max-w-4xl">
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
            className="h-8"
          />
          <Select
            value={showAllLogs ? "all" : "sync"}
            onValueChange={(v) => setShowAllLogs(v === "all")}
          >
            <SelectTrigger size="sm" className="h-8 w-32.5 shrink-0" aria-label="Log scope">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="sync">Sync logs</SelectItem>
              <SelectItem value="all">All logs</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="ghost" size="icon" onClick={() => void refreshLogs()} aria-label="Refresh logs">
            <RefreshCwIcon className="size-4" />
          </Button>
        </div>
        <div
          ref={logBoxRef}
          className="min-h-0 flex-1 overflow-y-auto rounded-lg bg-console-bg p-3 font-mono text-xs leading-relaxed text-console-fg"
        >
          {rows.length === 0 ? (
            <p className="text-console-muted">No matching log lines.</p>
          ) : (
            rows.map((row, i) =>
              row.kind === "group" ? (
                <LogGroupRow key={`g-${row.firstTs}-${i}`} row={row} />
              ) : (
                <LogLineRow key={`${row.line.ts}-${i}`} line={row.line} />
              ),
            )
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Repetitive rechunk / ingest lines are grouped; expand a group to inspect each line. Use the scope selector to include all server output.
        </p>
      </SheetContent>
    </Sheet>
  );
}
