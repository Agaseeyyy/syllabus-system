import { PhantomSkeleton } from "@/shared/components/phantom-skeleton";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";

// Mirrors AuditLogsView's default "system" tab: the tab/filter header row and
// the System Audit Trail table at its full page size. Columns and row count
// match audit-logs-columns.tsx and the page's pageSize of 12.
const SYSTEM_COLUMNS = ["Event", "Entity", "Detail", "When"];
const PAGE_SIZE = 12;

export default function AuditLogsLoading() {
  return (
    <div className="flex flex-1 flex-col">
      <div className="@container/main flex min-h-page flex-1 flex-col gap-4 p-4 lg:p-6 bg-muted/40">
        <PhantomSkeleton>
          <div className="flex flex-col">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="inline-flex h-8 w-fit items-center justify-center rounded-lg bg-muted p-0.75">
                <Skeleton className="h-full w-24" />
                <Skeleton className="h-full w-28" />
              </div>
              <div className="flex items-center gap-2">
                <Skeleton className="h-7 w-48" />
                <Skeleton className="h-7 w-48" />
              </div>
            </div>

            <div className="mt-4">
              <DataTableCard title="System Audit Trail">
                <div className="flex flex-col gap-4 px-4 py-4 lg:px-6">
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          {SYSTEM_COLUMNS.map((header) => (
                            <TableHead key={header}>{header}</TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {Array.from({ length: PAGE_SIZE }).map((_, i) => (
                          <TableRow key={i}>
                            <TableCell>
                              <div className="flex flex-col gap-1">
                                <Skeleton className="h-4 w-32" />
                                <Skeleton className="h-3 w-20" />
                              </div>
                            </TableCell>
                            <TableCell>
                              <Skeleton className="h-5 w-20" />
                            </TableCell>
                            <TableCell>
                              <Skeleton className="h-4 w-full max-w-64" />
                            </TableCell>
                            <TableCell>
                              <Skeleton className="ml-auto h-4 w-16" />
                            </TableCell>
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
          </div>
        </PhantomSkeleton>
      </div>
    </div>
  );
}
