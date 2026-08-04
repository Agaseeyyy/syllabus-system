"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";

import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { cardItem } from "@/shared/lib/animations";
import type { DeanStaffQueueItem } from "@/shared/lib/dean-staff";

import { QueueToolbar } from "@/modules/review/components/queue/queue-toolbar";
import { createQueueColumns } from "@/modules/review/utils/finalization-queue-columns";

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
      </DataTableCard>
    </motion.section>
  );
}
