"use client";

import { motion } from "motion/react";
import { cardItem } from "@/shared/lib/animations";
import {
  CardTitle,
} from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { IconFilter, IconRefresh } from "@tabler/icons-react";

import { DEFAULT_PENDING_APPROVALS } from "@/modules/review/lib/constants";

import { type ReviewQueueItem, type ReviewQueueStatus } from "@/modules/review/types/queue";
import { columns } from "@/modules/review/lib/helpers/pending-approvals-columns";

interface PendingApprovalsTableProps {
  items?: ReviewQueueItem[];
  newCount?: number;
}

// ─── Column definitions ───────────────────────────────────────────────────────

const DEFAULT_ITEMS = DEFAULT_PENDING_APPROVALS;

// ─── Component ────────────────────────────────────────────────────────────────

export function PendingApprovalsTable({
  items = DEFAULT_ITEMS,
  newCount = 12,
}: PendingApprovalsTableProps) {
  return (
    <motion.div
      variants={cardItem}
      whileHover={{ y: -1 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
    >
      <DataTableCard
        headerContent={
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-3">
                <CardTitle className="text-base font-semibold text-foreground">
                  Pending Approvals
                </CardTitle>
                <Badge
                  variant="outline"
                  className="rounded-full border-chart-3/30 bg-chart-3/10 px-2.5 py-0.5 text-xs font-semibold text-chart-3"
                >
                  {newCount} New
                </Badge>
              </div>

              <div className="flex items-center gap-2">
                <Button variant="ghost" size="icon" aria-label="Filter">
                  <IconFilter />
                </Button>
                <Button variant="ghost" size="icon" aria-label="Refresh">
                  <IconRefresh />
                </Button>
              </div>
            </div>
          </div>
        }
      >
        <DataTable
          columns={columns}
          data={items}
          emptyLabel="No pending approvals."
          pageSize={5}
          animateRows
          paginationLabel={(s, e, t) => `Showing ${s}–${e} of ${t}`}
        />
      </DataTableCard>
    </motion.div>
  );
}
