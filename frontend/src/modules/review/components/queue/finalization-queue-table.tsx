"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, Printer } from "lucide-react";

import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { CourseCodeBadge } from "@/shared/components/data-display/status-badge";
import type { DeanStaffQueueItem } from "@/shared/types/dean-staff";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/shared/components/ui/context-menu";

import { QueueToolbar } from "@/modules/review/components/queue/queue-toolbar";
import { createQueueColumns } from "@/modules/review/utils/print-queue-columns";
import { QueueActionButton } from "@/modules/review/components/queue/queue-action-button";
import { QueueStatusBadge } from "@/modules/review/components/queue/queue-status-badge";

type FinalizationQueueTableProps = {
  items: DeanStaffQueueItem[];
};

export function FinalizationQueueTable({ items }: FinalizationQueueTableProps) {
  const router = useRouter();
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 5,
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedProgram, setSelectedProgram] = useState("all");

  const columns = useMemo(() => createQueueColumns(), []);

  const programs = useMemo(
    () =>
      Array.from(new Set(items.map((item) => item.program))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [items],
  );

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const matchesProgram =
        selectedProgram === "all" || item.program === selectedProgram;
      const matchesQuery =
        query === "" ||
        item.courseCode.toLowerCase().includes(query) ||
        item.courseTitle.toLowerCase().includes(query) ||
        item.facultyName.toLowerCase().includes(query);
      return matchesProgram && matchesQuery;
    });
  }, [items, searchQuery, selectedProgram]);

  return (
    <section className="flex flex-col gap-4">
      <DataTableCard
        headerContent={
          <QueueToolbar
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            selectedProgram={selectedProgram}
            onProgramChange={setSelectedProgram}
            programs={programs}
            pendingCount={items.length}
          />
        }
      >
        <div className="hidden md:block">
          <DataTable
            columns={columns}
            data={filteredItems}
            emptyLabel="No syllabi awaiting check. Items approved by the Program Chair will appear here."
            pagination={pagination}
            onPaginationChange={setPagination}
            paginationLabel={(start, end, total) =>
              `Showing ${start}–${end} of ${total} entries`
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
                  onClick={() =>
                    router.push(`/instructors/syllabi-list/${row.original.id}`)
                  }
                >
                  <Eye className="size-3.5" />
                  <span>Open Full View</span>
                </ContextMenuItem>
              </ContextMenuContent>
            )}
          />
        </div>

        <div className="flex flex-col gap-3 p-4 md:hidden">
          {filteredItems.length ? (
            filteredItems.map((item) => (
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
        </div>
      </DataTableCard>
    </section>
  );
}
