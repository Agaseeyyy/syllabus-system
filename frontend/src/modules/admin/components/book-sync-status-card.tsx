"use client";

import { Square } from "lucide-react";

import { DashboardCard } from "@/shared/components/cards/dashboard-card";
import { Button } from "@/shared/components/ui/button";
import { Status, StatusIndicator, StatusLabel } from "@/shared/components/ui/status";
import { RelativeTime } from "@/shared/components/relative-time";
import type { SyncMonitorSnapshot } from "@/modules/admin/actions/get-sync-monitor.action";
import { SOURCE_LABELS } from "./book-sync-model";
import { BookSyncLogsSheet } from "./book-sync-logs-sheet";
import type { BookSyncController } from "./use-book-sync-monitor";

export function BookSyncStatusCard({
  controller,
  snapshot,
}: {
  controller: BookSyncController;
  snapshot: SyncMonitorSnapshot;
}) {
  const { stats, runningJob, lastCompletedJob } = snapshot.overview;
  const { isRunning, isCancelling, handleCancelJob } = controller;

  return (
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
                Started <RelativeTime date={runningJob.startedAt} />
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
        ) : isRunning && stats.manualRunPhase ? (
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground">
            Enriching catalog records ·{" "}
            <span className="font-semibold text-foreground">{stats.manualRunPhase}</span>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Last completed run</span>
            <span className="font-medium text-foreground text-right truncate">
              {lastCompletedJob ? (
                <>
                  {SOURCE_LABELS[lastCompletedJob.sourceType] ?? lastCompletedJob.sourceType}
                  {" · "}
                  <RelativeTime date={lastCompletedJob.finishedAt ?? lastCompletedJob.startedAt} />
                </>
              ) : (
                "Never"
              )}
            </span>
          </div>
        )}

        <BookSyncLogsSheet controller={controller} />
      </div>
    </DashboardCard>
  );
}
