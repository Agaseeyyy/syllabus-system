"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Eye, Printer } from "lucide-react";

import { Button } from "@/shared/components/ui/button";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { CourseCodeBadge } from "@/shared/components/data-display/status-badge";
import type {
  DeanStaffQueueItem,
  CheckStatusFilter,
} from "@/shared/types/dean-staff";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/shared/components/ui/context-menu";

import { QueueToolbar } from "@/modules/review/components/queue/queue-toolbar";
import { createQueueColumns } from "@/modules/review/utils/print-queue-columns";
import { QueueActionButton } from "@/modules/review/components/queue/queue-action-button";
import { QueueStatusBadge } from "@/modules/review/components/queue/queue-status-badge";
import { buildPrintQueueHref } from "@/modules/review/utils/print-queue-href";
import { useSyllabusDetailHref } from "@/shared/hooks/use-syllabus-detail-href";

const QUEUE_BASE_PATH = "/dean-staff/print-queue";

type FinalizationQueueTableProps = {
  items: DeanStaffQueueItem[];
  total: number;
  page: number;
  pageSize: number;
  /** Global awaiting-check count for the toolbar badge. */
  pendingCheck: number;
  /** Program filter options across all approved syllabi. */
  programs: string[];
  query: string;
  selectedProgram: string;
  statusFilter: CheckStatusFilter;
  /** Server-rendered card header (title, awaiting-check badge, status tabs).
   * Links carry the active filters, so it needs no client state. */
  header: React.ReactNode;
  /** When set, the queue is pre-filtered to this faculty member (from
   * ?faculty=); renders a banner with a clear-filter link. */
  facultyFilter?: string | null;
};

export function FinalizationQueueTable({
  items,
  total,
  page,
  pageSize,
  pendingCheck,
  programs,
  query,
  selectedProgram,
  statusFilter,
  header,
  facultyFilter = null,
}: FinalizationQueueTableProps) {
  const router = useRouter();
  const detailHref = useSyllabusDetailHref();
  const [queryDraft, setQueryDraft] = useState(query);

  // All filters live in the URL; the server component refetches per page.
  const buildHref = (overrides: Record<string, string | undefined>) =>
    buildPrintQueueHref(
      { query, selectedProgram, facultyFilter, statusFilter },
      overrides,
    );

  const pushHref = (overrides: Record<string, string | undefined>) =>
    router.push(buildHref(overrides));

  // Debounced search: push the q param once typing settles (resets to page 1).
  useEffect(() => {
    const timer = setTimeout(() => {
      if (queryDraft.trim() !== query) {
        pushHref({ q: queryDraft.trim() || undefined });
      }
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryDraft]);

  const columns = useMemo(() => createQueueColumns(), []);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  // Empty-state copy depends on the active tab: only "pending" waits for new
  // approvals; the other tabs are just currently empty.
  const emptyLabel =
    statusFilter === "pending"
      ? "No syllabi awaiting check. Items approved by the Program Chair will appear here."
      : statusFilter === "checked"
        ? "No checked syllabi found."
        : "No syllabi found.";

  return (
    <section className="flex flex-col gap-4">
      <DataTableCard
        headerContent={
          <div className="flex flex-col gap-4">
            {header}

            <QueueToolbar
              searchQuery={queryDraft}
              onSearchQueryChange={setQueryDraft}
              selectedProgram={selectedProgram}
              onProgramChange={(program) =>
                pushHref({
                  program: program !== "all" ? program : undefined,
                })
              }
              programs={programs}
              pendingCount={pendingCheck}
            />
            {facultyFilter ? (
              <div className="flex items-center justify-between gap-3 rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm">
                <span className="text-foreground">
                  Showing syllabi for{" "}
                  <span className="font-medium">{facultyFilter}</span>
                </span>
                <Link
                  href={QUEUE_BASE_PATH}
                  className="text-xs font-medium text-primary hover:text-primary/80"
                >
                  Clear filter
                </Link>
              </div>
            ) : null}
          </div>
        }
      >
        <div className="hidden md:block">
          <DataTable
            columns={columns}
            data={items}
            emptyLabel={emptyLabel}
            manualPagination
            rowCount={total}
            pagination={{ pageIndex: page - 1, pageSize }}
            onPaginationChange={(updater) => {
              const next =
                typeof updater === "function"
                  ? updater({ pageIndex: page - 1, pageSize })
                  : updater;
              pushHref({ page: String(next.pageIndex + 1) });
            }}
            paginationLabel={(start, end, rowCount) =>
              `Showing ${start}–${end} of ${rowCount} entries`
            }
            onRowClick={(row) => {
              router.push(
                `/dean-staff/print-queue/${row.original.id}?step=preview`,
              );
            }}
            renderRowContextMenu={(row) => (
              <ContextMenuContent className="w-52">
                <ContextMenuItem
                  onClick={() =>
                    router.push(
                      `/dean-staff/print-queue/${row.original.id}?step=preview`,
                    )
                  }
                >
                  <Printer className="size-3.5" />
                  <span>Review & Print</span>
                </ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem
                  onClick={() => router.push(detailHref(row.original.id))}
                >
                  <Eye className="size-3.5" />
                  <span>Open Full View</span>
                </ContextMenuItem>
              </ContextMenuContent>
            )}
          />
        </div>

        <div className="flex flex-col gap-3 p-4 md:hidden">
          {items.length ? (
            items.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-border/70 bg-card p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <CourseCodeBadge code={item.courseCode} color="primary" />
                    <p className="truncate text-sm font-semibold text-foreground">
                      {item.courseTitle}
                    </p>
                  </div>
                  <QueueStatusBadge status={item.checkStatus} />
                </div>
                <div className="mt-3 flex flex-col gap-1.5 text-sm">
                  <p className="text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Faculty:{" "}
                    </span>
                    {item.facultyName || "Unassigned"}
                  </p>
                  <p className="text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Program:{" "}
                    </span>
                    {item.program}
                  </p>
                  <p className="text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Approved:{" "}
                    </span>
                    {item.approvalDate}
                  </p>
                </div>
                <div className="mt-3 flex justify-end gap-1">
                  {item.queueActions.includes("preview") ? (
                    <QueueActionButton
                      label={`Review ${item.courseCode}`}
                      href={`/dean-staff/print-queue/${item.id}?step=preview`}
                      icon={<Eye />}
                    />
                  ) : null}
                </div>
              </div>
            ))
          ) : (
            <div className="rounded-lg border border-border/70 bg-card py-8 text-center text-sm text-muted-foreground">
              No syllabi awaiting check. Items approved by the Program Chair
              will appear here.
            </div>
          )}

          {totalPages > 1 ? (
            <div className="flex items-center justify-between pt-1">
              <p className="text-sm text-muted-foreground">
                Page {page} of {totalPages}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => pushHref({ page: String(page - 1) })}
                >
                  <ChevronLeft className="size-4" />
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => pushHref({ page: String(page + 1) })}
                >
                  Next
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </DataTableCard>
    </section>
  );
}
