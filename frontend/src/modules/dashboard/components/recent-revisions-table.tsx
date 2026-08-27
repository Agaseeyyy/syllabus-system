"use client";

import { useRouter } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { CardTitle } from "@/shared/components/ui/card";
import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import {
  ContextMenuContent,
  ContextMenuItem,
} from "@/shared/components/ui/context-menu";

import { columns, type SyllabusRevision } from "./recent-revisions-table/columns";

interface RecentRevisionsTableProps {
  revisions?: SyllabusRevision[];
}

export function RecentRevisionsTable({ revisions = [] }: RecentRevisionsTableProps) {
  const router = useRouter();

  return (
    <div>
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
          emptyLabel="No recent revisions."
          pageSize={5}
          paginationLabel={(s, e, t) =>
            `Showing ${s}–${e} of ${t} pending`
          }
          onRowClick={(row) => {
            router.push(row.original.actionHref);
          }}
          renderRowContextMenu={(row) => (
            <ContextMenuContent className="w-44">
              <ContextMenuItem
                onClick={() => {
                  router.push(row.original.actionHref);
                }}
              >
                <ExternalLink className="size-3.5" />
                <span>{row.original.actionLabel}</span>
              </ContextMenuItem>
            </ContextMenuContent>
          )}
        />
      </DataTableCard>
    </div>
  );
}
