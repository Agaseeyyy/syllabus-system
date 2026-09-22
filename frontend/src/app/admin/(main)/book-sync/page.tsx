import type { Metadata } from "next";

import {
  getSyncMonitor,
  type SyncMonitorSnapshot,
} from "@/modules/admin/actions/get-sync-monitor.action";
import { BookSyncMonitor } from "@/modules/admin/components/book-sync-monitor";

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export const metadata: Metadata = {
  title: "Book Sync | Admin",
  description: "Monitor and manage repository book synchronization",
};

export default async function AdminBookSyncPage() {
  const initial = await getSyncMonitor(1, 10);
  const snapshot: SyncMonitorSnapshot | null = initial.ok ? initial.snapshot : null;

  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex min-h-[calc(100vh-var(--header-height))] flex-1 flex-col gap-4 p-4 lg:p-6 bg-muted/40">
        <BookSyncMonitor
          initialSnapshot={snapshot}
          error={initial.ok ? undefined : initial.error}
        />
      </div>
    </div>
  );
}
