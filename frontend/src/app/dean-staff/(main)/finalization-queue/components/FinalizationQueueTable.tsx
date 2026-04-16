"use client";

import { useMemo, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { type ColumnDef } from "@tanstack/react-table";
import {
  CalendarRange,
  Download,
  Droplets,
  Eye,
  FileStack,
  Printer,
} from "lucide-react";
import Link from "next/link";

import { DataViewToolbar } from "@/components/data-view-toolbar";
import { DataTable } from "@/components/data-table";
import { DataTableCard } from "@/components/data-table-card";
import { PersonAvatar } from "@/components/person-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cardItem } from "@/lib/animations";
import {
  DEAN_STAFF_FINALIZATION_QUEUE,
  type DeanStaffFinalizationStatus,
  type DeanStaffQueueItem,
} from "@/lib/dean-staff";
import { cn } from "@/lib/utils";

function QueueStatusBadge({ status }: { status: DeanStaffFinalizationStatus }) {
  const className =
    status === "Awaiting Format"
      ? "border-chart-3/30 bg-chart-3/10 text-chart-3"
      : "border-primary/30 bg-primary/10 text-primary";

  return (
    <Badge
      variant="outline"
      className={cn(
        "rounded-full px-3 py-1 text-xs font-semibold",
        className,
      )}
    >
      <span className="size-2 rounded-full bg-current/80" />
      {status}
    </Badge>
  );
}

function QueueActionButton({
  label,
  href,
  icon,
}: {
  label: string;
  href: string;
  icon: ReactNode;
}) {
  return (
    <Button
      asChild
      variant="ghost"
      size="icon"
      className="text-muted-foreground hover:text-foreground"
      aria-label={label}
    >
      <Link href={href}>{icon}</Link>
    </Button>
  );
}

export function FinalizationQueueTable() {
  const [pagination, setPagination] = useState({
    pageIndex: 0,
    pageSize: 5,
  });

  const columns = useMemo<ColumnDef<DeanStaffQueueItem>[]>(
    () => [
      {
        accessorKey: "courseCode",
        header: "COURSE CODE",
        cell: ({ row }) => (
          <span className="font-semibold text-primary">
            {row.original.courseCode}
          </span>
        ),
      },
      {
        accessorKey: "courseTitle",
        header: "COURSE TITLE",
        cell: ({ row }) => (
          <p className="max-w-44 text-sm font-semibold leading-5 text-foreground">
            {row.original.courseTitle}
          </p>
        ),
      },
      {
        accessorKey: "facultyName",
        header: "FACULTY",
        cell: ({ row }) => (
          <div className="flex items-center gap-3">
            <PersonAvatar
              initials={row.original.facultyInitials}
              title={row.original.facultyName}
              fallbackClassName="bg-secondary text-muted-foreground"
            />
            <span className="text-sm text-muted-foreground">
              {row.original.facultyName}
            </span>
          </div>
        ),
      },
      {
        accessorKey: "program",
        header: "PROGRAM",
        cell: ({ row }) => (
          <span className="text-sm text-muted-foreground">
            {row.original.program}
          </span>
        ),
      },
      {
        accessorKey: "dateApproved",
        header: "DATE APPROVED",
        cell: ({ row }) => (
          <span className="text-sm text-muted-foreground">
            {row.original.approvalDate}
          </span>
        ),
      },
      {
        accessorKey: "finalizationStatus",
        header: "STATUS",
        cell: ({ row }) => (
          <QueueStatusBadge status={row.original.finalizationStatus} />
        ),
      },
      {
        id: "actions",
        header: "ACTIONS",
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            {row.original.queueActions.includes("format") ? (
              <QueueActionButton
                label={`Format ${row.original.courseCode}`}
                href={`/dean-staff/finalization-queue/${row.original.id}`}
                icon={<FileStack />}
              />
            ) : null}
            {row.original.queueActions.includes("watermark") ? (
              <QueueActionButton
                label={`Watermark ${row.original.courseCode}`}
                href={`/dean-staff/finalization-queue/${row.original.id}`}
                icon={<Droplets />}
              />
            ) : null}
            {row.original.queueActions.includes("preview") ? (
              <QueueActionButton
                label={`Preview ${row.original.courseCode}`}
                href={`/dean-staff/finalization-queue/${row.original.id}`}
                icon={<Eye />}
              />
            ) : null}
          </div>
        ),
      },
    ],
    [],
  );

  const toolbar = (
    <DataViewToolbar
      start={
        <>
          <Select defaultValue="all">
            <SelectTrigger className="border-border/70 bg-card/70">
              <SelectValue placeholder="Program: All" />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value="all">Program: All</SelectItem>
                <SelectItem value="bscs">BSCS</SelectItem>
                <SelectItem value="bsit">BSIT</SelectItem>
                <SelectItem value="bsis">BSIS</SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>

          <Button variant="outline" className="border-border/70 bg-card/70">
            <CalendarRange data-icon="inline-start" />
            Date Range
          </Button>

          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <span className="hidden h-5 w-px bg-border sm:block" />
            <span className="font-medium">12 Documents Pending</span>
          </div>
        </>
      }
      end={
        <>
          <Button
            variant="outline"
            className="border-primary/25 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary"
          >
            <Download data-icon="inline-start" />
            Export List
          </Button>

          <Button className="shadow-sm">
            <Printer data-icon="inline-start" />
            Batch Format
          </Button>
        </>
      }
    />
  );

  return (
    <motion.section
      variants={cardItem}
      whileHover={{ y: -1 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
      className="flex flex-col gap-4"
    >
      <DataTableCard headerContent={toolbar}>
        <DataTable
          columns={columns}
          data={DEAN_STAFF_FINALIZATION_QUEUE}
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
