"use client";

import { RefreshCwIcon, ScrollTextIcon } from "lucide-react";

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Input } from "@/shared/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/shared/components/ui/sheet";
import type { BookSyncController } from "./use-book-sync-monitor";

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
          className="min-h-0 flex-1 overflow-y-auto rounded-lg bg-console-bg p-3 font-mono text-xs leading-relaxed text-console-fg"
        >
          {(() => {
            const visible = logQuery
              ? logs.filter((l) => l.text.toLowerCase().includes(logQuery.toLowerCase()))
              : logs;
            if (visible.length === 0) {
              return <p className="text-console-muted">No matching log lines.</p>;
            }
            return visible.map((l, i) => (
              <div key={`${l.ts}-${i}`} className="flex gap-2 whitespace-pre-wrap break-all">
                <span className="shrink-0 text-console-muted">
                  {new Date(l.ts).toLocaleTimeString("en-US", { hour12: false })}
                </span>
                <span
                  className={
                    l.level === "error"
                      ? "text-console-error"
                      : l.level === "warn"
                        ? "text-console-warning"
                        : "text-console-fg"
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
  );
}
