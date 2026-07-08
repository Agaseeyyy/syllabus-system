import { type ColumnDef } from "@tanstack/react-table";
import Link from "next/link";

import { Button } from "@/shared/components/ui/button";
import { StatusBadge } from "@/shared/components/data-display/status-badge";

export type RevisionStatus = "Pending Review" | "Revision Req." | "Approved";

export interface SyllabusRevision {
  id: string;
  course: string;
  faculty: string;
  lastModified: string;
  status: RevisionStatus;
  actionLabel: string;
  actionHref: string;
}

export const columns: ColumnDef<SyllabusRevision>[] = [
  {
    accessorKey: "course",
    header: "Course",
    cell: ({ row }) => (
      <span className="font-medium text-sm text-foreground truncate block max-w-55">
        {row.getValue("course")}
      </span>
    ),
  },
  {
    accessorKey: "faculty",
    header: "Faculty",
    cell: ({ row }) => (
      <span className="text-sm text-muted-foreground whitespace-nowrap">
        {row.getValue("faculty")}
      </span>
    ),
  },
  {
    accessorKey: "lastModified",
    header: "Last Modified",
    cell: ({ row }) => (
      <span className="text-sm text-muted-foreground whitespace-nowrap">
        {row.getValue("lastModified")}
      </span>
    ),
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => (
      <StatusBadge status={row.getValue("status") as RevisionStatus} />
    ),
  },
  {
    id: "action",
    header: () => <span className="flex justify-end">Action</span>,
    cell: ({ row }) => (
      <div className="flex justify-end">
        <Button variant="ghost" asChild>
          <Link href={row.original.actionHref}>{row.original.actionLabel}</Link>
        </Button>
      </div>
    ),
  },
];
