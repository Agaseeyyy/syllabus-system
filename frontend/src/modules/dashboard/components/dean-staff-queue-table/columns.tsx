import { type ColumnDef } from "@tanstack/react-table";
import { Droplets, Eye, FileStack } from "lucide-react";
import Link from "next/link";

import { CourseCodeBadge } from "@/shared/components/data-display/status-badge";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import {
  DEAN_STAFF_FINALIZATION_QUEUE,
  type DeanStaffDashboardStatus,
  type DeanStaffQueueItem,
} from "@/shared/lib/dean-staff";
import { cn } from "@/shared/lib/utils";

export const DASHBOARD_QUEUE = DEAN_STAFF_FINALIZATION_QUEUE.slice(0, 4);

export function DeanStaffQueueStatusBadge({
  status,
}: {
  status: DeanStaffDashboardStatus;
}) {
  const statusClassName =
    status === "PC Approved"
      ? "border-chart-2/30 bg-chart-2/10 text-chart-2"
      : "border-chart-3/30 bg-chart-3/10 text-chart-3";

  return (
    <Badge
      variant="outline"
      className={cn(
        "rounded-full px-3 py-1 text-xs font-semibold",
        statusClassName,
      )}
    >
      <span className="size-2 rounded-full bg-current/80" />
      {status}
    </Badge>
  );
}

export const columns: ColumnDef<DeanStaffQueueItem>[] = [
  {
    id: "courseCode",
    header: "Course Code",
    cell: ({ row }) => (
      <div className="flex items-center gap-3">
        <CourseCodeBadge code={row.original.courseCode} color="primary" />
        <div className="min-w-0">
          <p className="font-semibold text-foreground">{row.original.courseCode}</p>
          <p className="text-xs text-muted-foreground">
            {row.original.courseTitle}
          </p>
        </div>
      </div>
    ),
  },
  {
    accessorKey: "facultyName",
    header: "Faculty Member",
    cell: ({ row }) => (
      <span className="text-sm font-medium text-foreground whitespace-nowrap">
        {row.original.facultyName}
      </span>
    ),
  },
  {
    accessorKey: "program",
    header: "Program",
    cell: ({ row }) => (
      <span className="text-sm text-muted-foreground whitespace-nowrap">
        {row.original.program}
      </span>
    ),
  },
  {
    accessorKey: "approvalDate",
    header: "Approval Date",
    cell: ({ row }) => (
      <span className="text-sm text-muted-foreground whitespace-nowrap">
        {row.original.approvalDate}
      </span>
    ),
  },
  {
    accessorKey: "dashboardStatus",
    header: "Status",
    cell: ({ row }) => (
      <DeanStaffQueueStatusBadge status={row.original.dashboardStatus} />
    ),
  },
  {
    id: "actions",
    header: () => <span className="flex justify-end pr-2">Actions</span>,
    cell: ({ row }) => (
      <div className="flex items-center justify-end gap-1">
        {row.original.dashboardActions.includes("watermark") ? (
          <Button
            asChild
            variant="ghost"
            size="icon"
            className="size-9 text-muted-foreground hover:text-foreground"
            aria-label={`Apply watermark to ${row.original.courseCode}`}
          >
            <Link href={`/dean-staff/finalization-queue/${row.original.id}`}>
              <Droplets />
            </Link>
          </Button>
        ) : null}
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="size-9 text-muted-foreground hover:text-foreground"
          aria-label={`Preview ${row.original.courseCode}`}
        >
          <Link href={`/dean-staff/finalization-queue/${row.original.id}`}>
            {row.original.dashboardActions.includes("watermark") ? (
              <FileStack />
            ) : (
              <Eye />
            )}
          </Link>
        </Button>
      </div>
    ),
  },
];
