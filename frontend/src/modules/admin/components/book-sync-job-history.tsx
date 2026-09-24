"use client";

import { Copy, RefreshCwIcon, ScrollTextIcon } from "lucide-react";
import { toast } from "sonner";

import { CardTitle } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/shared/components/ui/context-menu";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import type { SyncMonitorSnapshot } from "@/modules/admin/actions/get-sync-monitor.action";
import { columns } from "./book-sync-columns";
import type { BookSyncController } from "./use-book-sync-monitor";

export function BookSyncJobHistory({
  controller,
  snapshot,
}: {
  controller: BookSyncController;
  snapshot: SyncMonitorSnapshot;
}) {
  const { refresh, isRefreshing, setLogsOpen } = controller;

  return (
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
  );
}
