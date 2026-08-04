"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Droplets, Eye, FileStack } from "lucide-react";

import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { CourseCodeBadge } from "@/shared/components/data-display/status-badge";
import { cardItem } from "@/shared/lib/animations";
import type { DeanStaffQueueItem } from "@/shared/lib/dean-staff";

import { QueueToolbar } from "@/modules/review/components/queue/queue-toolbar";
import { createQueueColumns } from "@/modules/review/utils/finalization-queue-columns";
import { QueueActionButton } from "@/modules/review/components/queue/queue-action-button";
import { QueueStatusBadge } from "@/modules/review/components/queue/queue-status-badge";

type FinalizationQueueTableProps = {
  items: DeanStaffQueueItem[];
};

export function FinalizationQueueTable({ items }: FinalizationQueueTableProps) {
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
    <motion.section
      variants={cardItem}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className="flex flex-col gap-4"
    >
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
            emptyLabel="No syllabi awaiting finalization. Items approved by the Program Chair will appear here."
            pagination={pagination}
            onPaginationChange={setPagination}
            paginationLabel={(start, end, total) =>
              `Showing ${start}–${end} of ${total} entries`
            }
            animateRows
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
                  <QueueStatusBadge status={item.finalizationStatus} />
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
                  {item.queueActions.includes("format") ? (
                    <QueueActionButton
                      label={`Format ${item.courseCode}`}
                      href={`/dean-staff/finalization-queue/${item.id}?step=format`}
                      icon={<FileStack />}
                    />
                  ) : null}
                  {item.queueActions.includes("watermark") ? (
                    <QueueActionButton
                      label={`Watermark ${item.courseCode}`}
                      href={`/dean-staff/finalization-queue/${item.id}?step=watermark`}
                      icon={<Droplets />}
                    />
                  ) : null}
                  {item.queueActions.includes("preview") ? (
                    <QueueActionButton
                      label={`Preview ${item.courseCode}`}
                      href={`/dean-staff/finalization-queue/${item.id}?step=preview`}
                      icon={<Eye />}
                    />
                  ) : null}
                </div>
              </div>
            ))
          ) : (
            <div className="rounded-lg border border-border/70 bg-card py-8 text-center text-sm text-muted-foreground">
              No syllabi awaiting finalization. Items approved by the Program
              Chair will appear here.
            </div>
          )}
        </div>
      </DataTableCard>
    </motion.section>
  );
}
