"use client";

import { motion } from "motion/react";
import { cardItem } from "@/shared/lib/animations";
import { CardTitle } from "@/shared/components/ui/card";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";

import { columns, type SyllabusRevision } from "./recent-revisions-table/columns";
import { DEFAULT_REVISIONS } from "../data/mock/recent-revisions";

interface RecentRevisionsTableProps {
  revisions?: SyllabusRevision[];
}

export function RecentRevisionsTable({
  revisions = DEFAULT_REVISIONS,
}: RecentRevisionsTableProps) {
  return (
    <motion.div
      variants={cardItem}
      whileHover={{ y: -1 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
    >
      <DataTableCard
        headerContent={
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <CardTitle className="text-base font-semibold text-foreground">
              Recent Syllabus Revisions
            </CardTitle>
          </div>
        }
      >
        <DataTable
          columns={columns}
          data={revisions}
          emptyLabel="No pending revisions."
          pageSize={5}
          animateRows
          paginationLabel={(s, e, t) =>
            `Showing ${s}–${e} of ${t} pending`
          }
        />
      </DataTableCard>
      {process.env.NODE_ENV === "development" && (
        <div className="mx-4 mb-2 rounded-md border border-dashed border-muted-foreground/20 bg-muted/30 px-3 py-1.5 text-center text-xs text-muted-foreground/60">
          Showing sample data
        </div>
      )}
    </motion.div>
  );
}
