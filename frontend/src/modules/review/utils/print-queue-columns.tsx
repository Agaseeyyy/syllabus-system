import { type ColumnDef } from "@tanstack/react-table";
import { Eye, Pencil } from "lucide-react";

import { PersonAvatar } from "@/shared/components/branding/person-avatar";
import { QueueStatusBadge } from "@/modules/review/components/queue/queue-status-badge";
import { QueueActionButton } from "@/modules/review/components/queue/queue-action-button";
import type { DeanStaffQueueItem } from "@/shared/types/dean-staff";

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
            src={row.original.facultyImage}
            name={row.original.facultyName}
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
      accessorKey: "checkStatus",
      header: "STATUS",
      cell: ({ row }) => (
        <QueueStatusBadge status={row.original.checkStatus} />
      ),
    },
    {
      id: "actions",
      header: "ACTIONS",
      cell: ({ row }) =>
        row.original.queueActions.includes("preview") ? (
          <div className="flex items-center justify-end gap-1">
            <QueueActionButton
              label={`Review ${row.original.courseCode}`}
              href={`/dean-staff/print-queue/${row.original.id}?step=preview`}
              icon={<Eye />}
            />
            <QueueActionButton
              label={`Edit ${row.original.courseCode}`}
              href={`/dean-staff/print-queue/${row.original.id}?mode=edit`}
              icon={<Pencil />}
            />
          </div>
        ) : null,
    },
  ];
}
