import type { ReactNode } from "react";

import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { CardTitle } from "@/shared/components/ui/card";
import { DashboardCard } from "@/shared/components/cards/dashboard-card";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";

// The real BookSyncMonitor builds every card from a live snapshot and its job
// history columns render relative timestamps, so this fallback reuses the same
// card shells and static headings with pulsing bars in place of the values.
const JOB_HISTORY_COLUMNS = ["Source", "Status", "Records", "Duration", "Error", "Started"];
const JOB_HISTORY_ROWS = 8;

function StatCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <DashboardCard title={title} description={description}>
      {children}
    </DashboardCard>
  );
}

export default function BookSyncLoading() {
  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex min-h-page flex-1 flex-col gap-4 p-4 lg:p-6 bg-muted/40">
        <PhantomSkeleton>
          <div className="flex flex-col gap-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard title="Books Stored" description="Total indexed repository items">
                <Skeleton className="h-9 w-16" />
              </StatCard>
              <StatCard title="Text Chunks" description="Searchable content segments">
                <Skeleton className="h-9 w-16" />
              </StatCard>
              <StatCard title="Authors Indexed" description="Unique book contributors">
                <Skeleton className="h-9 w-16" />
              </StatCard>
              <StatCard title="Embedding Coverage" description="0 of 0 books">
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-9 w-14" />
                  <Skeleton className="h-2 w-full" />
                </div>
              </StatCard>
            </div>

            <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
              <div className="flex flex-col gap-5 lg:col-span-5">
                <DashboardCard
                  size="sm"
                  title="Sync Engine Status"
                  description="Real-time worker and system status"
                >
                  <div className="flex flex-col gap-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <Skeleton className="h-3.5 w-32" />
                      <Skeleton className="h-3.5 w-40" />
                    </div>
                    <Skeleton className="h-7 w-full" />
                  </div>
                </DashboardCard>

                <DashboardCard
                  size="sm"
                  title="Automated Schedule"
                  description="Cron-based automated nightly sync"
                  action={<Skeleton className="h-3.5 w-16" />}
                >
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-col gap-2.5">
                      <div className="flex flex-col gap-2">
                        <Skeleton className="h-8 w-full" />
                        <div className="flex items-center gap-2">
                          <Skeleton className="h-3.5 w-9 shrink-0" />
                          <Skeleton className="h-8 w-full" />
                        </div>
                      </div>
                      <Skeleton className="h-3.5 w-full" />
                    </div>
                    <Skeleton className="h-7 w-full" />
                  </div>
                </DashboardCard>
              </div>

              <div className="lg:col-span-7">
                <DashboardCard
                  size="sm"
                  title="Manual Operations"
                  description="Trigger targeted catalog ingestion or backfill data enrichment"
                >
                  <div className="flex w-full flex-col">
                    <Skeleton className="mb-4 h-8 w-full" />
                    <div className="flex flex-col gap-2">
                      <Skeleton className="h-3.5 w-32" />
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <Skeleton className="h-10" />
                        <Skeleton className="h-10" />
                        <Skeleton className="h-10" />
                      </div>
                      <Skeleton className="h-3.5 w-full" />
                    </div>
                    <div className="mt-4 flex flex-col gap-3 rounded-lg border border-border/60 bg-muted/20 p-3">
                      <Skeleton className="h-3.5 w-44" />
                      <div className="flex items-center gap-3">
                        <Skeleton className="h-3.5 w-28 shrink-0" />
                        <Skeleton className="h-8 w-20" />
                        <Skeleton className="h-3.5 w-full" />
                      </div>
                    </div>
                    <Skeleton className="mt-4 h-7 w-full" />
                  </div>
                </DashboardCard>
              </div>
            </div>

            <DataTableCard
              headerContent={
                <div className="flex w-full flex-row items-center justify-between gap-3">
                  <CardTitle>Job History</CardTitle>
                  <Skeleton className="h-7 w-24" />
                </div>
              }
            >
              <div className="flex flex-col gap-4 px-4 py-4 lg:px-6">
                <div className="overflow-x-auto rounded-lg border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {JOB_HISTORY_COLUMNS.map((header) => (
                          <TableHead key={header}>{header}</TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {Array.from({ length: JOB_HISTORY_ROWS }).map((_, i) => (
                        <TableRow key={i}>
                          {JOB_HISTORY_COLUMNS.map((header) => (
                            <TableCell key={header}>
                              <Skeleton className="h-4 w-full max-w-28" />
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <div className="flex items-center justify-between px-1">
                  <Skeleton className="h-4 w-40" />
                  <div className="flex items-center gap-2">
                    <Skeleton className="h-8 w-20" />
                    <Skeleton className="h-8 w-20" />
                  </div>
                </div>
              </div>
            </DataTableCard>
          </div>
        </PhantomSkeleton>
      </div>
    </div>
  );
}
