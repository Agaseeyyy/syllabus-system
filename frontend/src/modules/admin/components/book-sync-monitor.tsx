"use client";

import type { SyncMonitorSnapshot } from "@/modules/admin/actions/get-sync-monitor.action";
import { useBookSyncMonitor } from "./use-book-sync-monitor";
import { BookSyncStatCards } from "./book-sync-stat-cards";
import { BookSyncStatusCard } from "./book-sync-status-card";
import { BookSyncScheduleCard } from "./book-sync-schedule-card";
import { BookSyncManualOperations } from "./book-sync-manual-operations";
import { BookSyncJobHistory } from "./book-sync-job-history";

// Composition root for the admin book sync page. All client state, polling and
// server-action handlers live in useBookSyncMonitor; each card below is a
// presentational sub-component fed from that controller.
export function BookSyncMonitor({
  initialSnapshot,
  error,
}: {
  initialSnapshot: SyncMonitorSnapshot | null;
  error?: string;
}) {
  const controller = useBookSyncMonitor(initialSnapshot);

  if (error || !controller.snapshot) {
    return <p className="p-4 text-sm text-muted-foreground">{error ?? "No sync monitor data available."}</p>;
  }

  const snapshot = controller.snapshot;

  return (
    <div className="flex flex-col gap-5">
      <BookSyncStatCards snapshot={snapshot} />

      {/* Main Operations Grid: Left (Status + Schedule) & Right (Manual Operations) */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <div className="flex flex-col gap-5 lg:col-span-5">
          <BookSyncStatusCard controller={controller} snapshot={snapshot} />
          <BookSyncScheduleCard controller={controller} snapshot={snapshot} />
        </div>

        <div className="lg:col-span-7">
          <BookSyncManualOperations controller={controller} snapshot={snapshot} />
        </div>
      </div>

      <BookSyncJobHistory controller={controller} snapshot={snapshot} />
    </div>
  );
}
