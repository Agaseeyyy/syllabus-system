"use client";

import { motion } from "motion/react";
import { type ColumnDef } from "@tanstack/react-table";
import { Droplets, Eye, FileStack, Filter, Printer } from "lucide-react";
import Link from "next/link";

import { DataTable } from "@/shared/components/data-display/data-table";
import { DataTableCard } from "@/shared/components/data-display/data-table-card";
import { CourseCodeBadge } from "@/shared/components/data-display/status-badge";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { CardTitle } from "@/shared/components/ui/card";
import { cardItem } from "@/shared/lib/animations";
import {
  DEAN_STAFF_FINALIZATION_QUEUE,
  type DeanStaffDashboardStatus,
  type DeanStaffQueueItem,
} from "@/shared/lib/dean-staff";
import { cn } from "@/shared/lib/utils";

const DASHBOARD_QUEUE = DEAN_STAFF_FINALIZATION_QUEUE.slice(0, 4);

const columns: ColumnDef<DeanStaffQueueItem>[] = [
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

function DeanStaffQueueStatusBadge({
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

export function DeanStaffQueueTable() {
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
              <Button className="shadow-sm">
                <Printer data-icon="inline-start" />
                Batch Print
              </Button>
            </div>
          </div>
        }
      >
        <DataTable
          columns={columns}
          data={DASHBOARD_QUEUE}
          emptyLabel="No finalization items."
          pageSize={4}
          animateRows
          paginationLabel={() =>
            "Showing 4 of 12 pending syllabi in the finalization queue"
          }
        />
      </DataTableCard>
    </motion.section>
  );
}
