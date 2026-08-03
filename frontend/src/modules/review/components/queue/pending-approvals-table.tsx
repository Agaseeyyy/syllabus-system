"use client";

import { motion } from "motion/react";
import { cardItem } from "@/shared/lib/animations";
import {
  CardTitle,
} from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { RefreshCw } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { useRouter } from "next/navigation";

import { type ReviewQueueItem } from "@/modules/review/types/queue";
import { columns } from "@/modules/review/utils/pending-approvals-columns";

interface PendingApprovalsTableProps {
  items?: ReviewQueueItem[];
  newCount?: number;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function PendingApprovalsTable({
  items = [],
  newCount = 0,
}: PendingApprovalsTableProps) {
  const router = useRouter();

  return (
    <motion.div variants={cardItem}>
      <DataTableCard
        headerContent={
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-3">
                <CardTitle className="text-base font-semibold text-foreground">
                  Pending Approvals
                </CardTitle>
                {items.length > 0 ? (
                  <Badge
                    variant="outline"
                    className="rounded-full border-chart-3/30 bg-chart-3/10 px-2.5 py-0.5 text-xs font-semibold text-chart-3"
                  >
                    {newCount} awaiting review
                  </Badge>
                ) : null}
              </div>

              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Refresh"
                    onClick={() => router.refresh()}
                  >
                    <RefreshCw />
                  </Button>
                </TooltipTrigger>
                <TooltipContent sideOffset={8}>Refresh</TooltipContent>
              </Tooltip>
            </div>
          </div>
        }
      >
        <DataTable
          columns={columns}
          data={items}
          emptyLabel="No syllabi awaiting review."
          pageSize={5}
          animateRows
          paginationLabel={(s, e, t) => `Showing ${s}–${e} of ${t}`}
        />
      </DataTableCard>
    </motion.div>
  );
}
