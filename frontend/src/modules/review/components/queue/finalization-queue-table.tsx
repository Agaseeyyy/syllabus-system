"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";

import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { Badge } from "@/shared/components/ui/badge";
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

  const columns = useMemo(() => createQueueColumns(), []);

  return (
    <motion.section
      variants={cardItem}
      whileHover={{ y: -1 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className="flex flex-col gap-4"
    >
      <DataTableCard headerContent={<QueueToolbar />}>
        <DataTable
          columns={columns}
          data={items}
          emptyLabel="No finalization items."
          pagination={pagination}
          onPaginationChange={setPagination}
          paginationLabel={(start, end, total) =>
            `Showing ${start}–${end} of ${total} entries`
          }
          animateRows
        />

        <div className="flex items-center gap-3 px-6 pb-5">
          <Badge
            variant="outline"
            className="rounded-md border-border/70 bg-background px-2.5 py-1 text-xs font-medium text-muted-foreground"
          >
            5 per page
          </Badge>
        </div>
      </DataTableCard>
    </motion.section>
  );
}
