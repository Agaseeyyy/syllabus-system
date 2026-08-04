"use client";

import { motion } from "motion/react";
import { Filter, Printer } from "lucide-react";

import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { Button } from "@/shared/components/ui/button";
import { CardTitle } from "@/shared/components/ui/card";
import { cardItem } from "@/shared/lib/animations";
import type { DeanStaffQueueItem } from "@/shared/lib/dean-staff";

import { columns } from "./dean-staff-queue-table/columns";

export function DeanStaffQueueTable({
  items,
}: {
  items: DeanStaffQueueItem[];
}) {
  return (
    <motion.section
      variants={cardItem}
      whileHover={{ y: -1 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-semibold text-foreground">
            Finalization Queue
          </h2>
          <p className="text-sm text-muted-foreground">
            Syllabi approved by Program Chair (PC) awaiting final document control.
          </p>
        </div>
      </div>

      <DataTableCard
        headerContent={
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <CardTitle className="text-base font-semibold text-foreground">
              Pending Documents
            </CardTitle>
            <div className="flex items-center gap-2">
              <Button variant="outline" className="border-border/70 bg-card/70">
                <Filter data-icon="inline-start" />
                Filter
              </Button>
              <Button>
                <Printer data-icon="inline-start" />
                Batch Print
              </Button>
            </div>
          </div>
        }
      >
        <DataTable
          columns={columns}
          data={items}
          emptyLabel="No finalization items."
          pageSize={4}
          animateRows
          paginationLabel={(start, end, total) =>
            `Showing ${start}–${end} of ${total} pending syllabi`
          }
        />
      </DataTableCard>
    </motion.section>
  );
}
