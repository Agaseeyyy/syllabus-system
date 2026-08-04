import { type ColumnDef } from "@tanstack/react-table";
import {
  Droplets,
  Eye,
  FileStack,
} from "lucide-react";
import Link from "next/link";

import { PersonAvatar } from "@/shared/components/branding/person-avatar";
import { QueueStatusBadge } from "@/modules/review/components/queue/queue-status-badge";
import { QueueActionButton } from "@/modules/review/components/queue/queue-action-button";
import type { DeanStaffFinalizationStatus, DeanStaffQueueItem } from "@/shared/lib/dean-staff";

// ─── Columns ──────────────────────────────────────────────────────────────────

export function createQueueColumns(): ColumnDef<DeanStaffQueueItem>[] {
  return [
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
      cell: ({ row }) => {
        const base = `/dean-staff/finalization-queue/${row.original.id}`;
        return (
          <div className="flex items-center justify-end gap-1">
            {row.original.queueActions.includes("format") ? (
              <QueueActionButton
                label={`Format ${row.original.courseCode}`}
                href={`${base}?step=format`}
                icon={<FileStack />}
              />
            ) : null}
            {row.original.queueActions.includes("watermark") ? (
              <QueueActionButton
                label={`Watermark ${row.original.courseCode}`}
                href={`${base}?step=watermark`}
                icon={<Droplets />}
              />
            ) : null}
            {row.original.queueActions.includes("preview") ? (
              <QueueActionButton
                label={`Preview ${row.original.courseCode}`}
                href={`${base}?step=preview`}
                icon={<Eye />}
              />
            ) : null}
          </div>
        );
      },
    },
  ];
}